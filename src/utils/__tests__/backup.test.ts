import { describe, expect, it } from 'vitest'
import { planImport, validateBackup } from '../backup'

const validBackup = {
  version: 1,
  exportedAt: 1700000000000,
  items: [
    {
      _id: 'a1',
      name: '客厅空调',
      category: 'appliance',
      warrantyMonths: 36,
      status: 'active'
    },
    { _id: 'a2', name: '', category: 'appliance' }
  ],
  records: [{ _id: 'r1', itemId: 'a1', type: 'maintain', date: 1700000000000 }],
  reminders: [
    {
      _id: 'm1',
      itemId: 'a1',
      kind: 'maintain',
      cycleDays: 90,
      nextDueAt: 1700000000000,
      advanceDays: 7,
      enabled: true,
      notifyState: 'pending'
    }
  ],
  attachments: [
    {
      _id: 'f1',
      itemId: 'a1',
      fileID: '',
      type: 'manual',
      name: '空调说明书',
      url: 'https://example.com/manual.pdf'
    }
  ],
  settings: { defaultAdvanceDays: 7, categories: [], reminderChannel: 'subscribe' }
}

describe('备份校验', () => {
  it('接受合法备份并跳过脏数据', () => {
    const result = validateBackup(validBackup)
    expect(result.ok).toBe(true)
    expect(result.counts.items).toBe(1)
    expect(result.counts.records).toBe(1)
    expect(result.counts.reminders).toBe(1)
    expect(result.counts.attachments).toBe(1)
    expect(result.payload?.attachments[0].url).toBe('https://example.com/manual.pdf')
    expect(result.payload?.attachments[0].name).toBe('空调说明书')
    expect(result.message).toContain('跳过 1 条无效数据')
  })

  it('拒绝错误版本', () => {
    const result = validateBackup({ ...validBackup, version: 99 })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('版本不支持')
  })

  it('拒绝非对象内容', () => {
    expect(validateBackup('not json').ok).toBe(false)
  })

  it('空备份视为无效', () => {
    const result = validateBackup({ version: 1, items: [], records: [], reminders: [], attachments: [] })
    expect(result.ok).toBe(false)
  })

  it('保留就诊记录的复诊字段与复诊提醒', () => {
    const result = validateBackup({
      version: 1,
      items: [{ _id: 'p1', name: '橘猫', category: 'pet' }],
      records: [
        {
          _id: 'v1',
          itemId: 'p1',
          type: 'visit',
          date: 1700000000000,
          followupAt: 1700100000000,
          followupAdvanceDays: 3
        }
      ],
      reminders: [
        {
          _id: 'f1',
          itemId: 'p1',
          kind: 'followup',
          recordId: 'v1',
          cycleDays: 0,
          nextDueAt: 1700100000000,
          advanceDays: 3,
          enabled: true,
          notifyState: 'pending'
        }
      ],
      attachments: []
    })
    expect(result.ok).toBe(true)
    expect(result.payload?.records[0].type).toBe('visit')
    expect(result.payload?.records[0].followupAt).toBe(1700100000000)
    expect(result.payload?.reminders[0].kind).toBe('followup')
    expect(result.payload?.reminders[0].recordId).toBe('v1')
  })
})

describe('导入预演', () => {
  it('按 _id 判断新增与覆盖', () => {
    const validation = validateBackup(validBackup)
    expect(validation.payload).toBeTruthy()
    const plan = planImport(validation.payload!, {
      items: new Set(['a1']),
      attachments: new Set(),
      records: new Set(),
      reminders: new Set(),
      hasSettings: false
    })
    expect(plan.items).toEqual({ create: 0, update: 1, skipped: 0 })
    expect(plan.records).toEqual({ create: 1, update: 0, skipped: 0 })
    expect(plan.settings).toBe('create')
  })
})
