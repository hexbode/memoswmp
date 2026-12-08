import { describe, expect, it } from 'vitest'
import { buildDueEntries, calcNextDueAt, pickActionable } from '../reminder'
import { parseDateInput, toDateInput } from '../date'
import type { ItemSummary, Reminder } from '@/types'

const item: ItemSummary = {
  _id: 'item_1',
  name: '客厅空调',
  category: 'appliance',
  purchaseDate: parseDateInput('2023-06-01'),
  warrantyMonths: 36,
  warrantyEndAt: parseDateInput('2026-06-01') as number,
  status: 'active',
  updatedAt: Date.now()
}

const settings = { defaultAdvanceDays: 7 }

describe('保养周期', () => {
  it('完成后从完成时间推算下一次', () => {
    const next = calcNextDueAt({
      lastDoneAt: parseDateInput('2026-03-01') as number,
      cycleDays: 90
    }) as number
    expect(toDateInput(next)).toBe('2026-05-30')
  })

  it('新物品没有完成记录时从购买日期推算', () => {
    const next = calcNextDueAt({
      purchaseDate: parseDateInput('2026-01-01') as number,
      cycleDays: 30
    }) as number
    expect(toDateInput(next)).toBe('2026-01-31')
  })

  it('周期为 0 时返回空', () => {
    expect(calcNextDueAt({ cycleDays: 0 })).toBeUndefined()
  })
})

describe('到期条目汇总', () => {
  const now = parseDateInput('2026-05-30') as number + 9 * 3600 * 1000

  it('保修到期会进入提醒窗口', () => {
    const entries = buildDueEntries([item], [], settings, now)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe('warranty')
    expect(entries[0].state).toBe('due')
    expect(pickActionable(entries)).toHaveLength(1)
  })

  it('停用的保养提醒不参与汇总', () => {
    const reminder: Reminder = {
      _id: 'r1',
      itemId: item._id,
      kind: 'maintain',
      title: '清洗滤网',
      cycleDays: 90,
      nextDueAt: parseDateInput('2026-06-02') as number,
      advanceDays: 7,
      enabled: false,
      notifyState: 'pending'
    }
    expect(buildDueEntries([item], [reminder], settings, now)).toHaveLength(1)
  })

  it('复诊提醒会进入到期条目并带上记录 id', () => {
    const followup: Reminder = {
      _id: 'f1',
      itemId: item._id,
      kind: 'followup',
      recordId: 'record_1',
      title: '复诊提醒',
      cycleDays: 0,
      nextDueAt: parseDateInput('2026-05-31') as number,
      advanceDays: 1,
      enabled: true,
      notifyState: 'pending'
    }
    const entries = buildDueEntries([item], [followup], settings, now)
    const entry = entries.find((item) => item.kind === 'followup')
    expect(entry).toBeTruthy()
    expect(entry?.recordId).toBe('record_1')
    expect(entry?.state).toBe('due')
  })

  it('已归档物品不参与汇总', () => {
    const archived: ItemSummary = { ...item, status: 'archived' }
    expect(buildDueEntries([archived], [], settings, now)).toHaveLength(0)
  })

  it('条目按到期时间升序排列', () => {
    const reminder: Reminder = {
      _id: 'r1',
      itemId: item._id,
      kind: 'maintain',
      title: '清洗滤网',
      cycleDays: 90,
      nextDueAt: parseDateInput('2026-05-25') as number,
      advanceDays: 7,
      enabled: true,
      notifyState: 'pending'
    }
    const entries = buildDueEntries([item], [reminder], settings, now)
    expect(entries[0].kind).toBe('maintain')
    expect(entries[0].state).toBe('overdue')
  })
})
