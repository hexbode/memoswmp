import { describe, expect, it } from 'vitest'
import { calcWarrantyEndAt, getWarrantyInfo } from '../warranty'
import { daysUntil, parseDateInput, toDateInput } from '../date'

describe('保修计算', () => {
  it('购买日期 + 保修月数得到正确的截止日', () => {
    const purchase = parseDateInput('2023-06-01') as number
    const endAt = calcWarrantyEndAt(purchase, 36) as number
    expect(toDateInput(endAt)).toBe('2026-06-01')
  })

  it('月末对齐：1 月 31 日加 1 个月得到 2 月 29 日（闰年）', () => {
    const purchase = parseDateInput('2024-01-31') as number
    const endAt = calcWarrantyEndAt(purchase, 1) as number
    expect(toDateInput(endAt)).toBe('2024-02-29')
  })

  it('没有购买日期或保修月数时返回空', () => {
    expect(calcWarrantyEndAt(undefined, 12)).toBeUndefined()
    expect(calcWarrantyEndAt(Date.now(), 0)).toBeUndefined()
  })

  it('剩余天数按自然日计算：到期当天为 0，过期后为负数', () => {
    const endAt = calcWarrantyEndAt(parseDateInput('2023-06-01') as number, 36) as number
    const sameDay = parseDateInput('2026-06-01') as number + 10 * 60 * 60 * 1000
    expect(daysUntil(endAt, sameDay)).toBe(0)
    const before = parseDateInput('2026-05-31') as number
    expect(daysUntil(endAt, before)).toBe(1)
    const after = parseDateInput('2026-07-01') as number
    expect(daysUntil(endAt, after)).toBe(-30)
  })

  it('保修状态与进度范围正确', () => {
    const purchase = parseDateInput('2023-06-01') as number
    const endAt = calcWarrantyEndAt(purchase, 36) as number
    const info = getWarrantyInfo(
      { purchaseDate: purchase, warrantyMonths: 36, warrantyEndAt: endAt },
      parseDateInput('2024-06-01') as number
    )
    expect(info.state).toBe('active')
    expect(info.percent).toBeGreaterThan(30)
    expect(info.percent).toBeLessThan(40)

    const expired = getWarrantyInfo(
      { purchaseDate: purchase, warrantyMonths: 36, warrantyEndAt: endAt },
      parseDateInput('2027-01-01') as number
    )
    expect(expired.state).toBe('expired')
    expect(expired.percent).toBe(100)
  })
})
