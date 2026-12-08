/**
 * 保修计算
 * 规则（与云函数 dailyNotify 保持一致）：
 * - warrantyEndAt = 购买日期 + 保修月数（自然月，月末对齐），截止到当天 23:59:59
 * - 剩余天数按自然日计算，不落库
 */
import type { Item, WarrantyInfo } from '@/types'
import { addMonths, daysUntil, endOfDay, shanghai } from './date'

/** 参与计算的物品最小字段集合 */
type WarrantySource = Pick<Item, 'purchaseDate' | 'warrantyMonths' | 'warrantyEndAt'>

/**
 * 计算保修截止时间戳
 * @param purchaseDate 购买日期时间戳
 * @param warrantyMonths 保修月数，<=0 视为无保修
 */
export function calcWarrantyEndAt(
  purchaseDate?: number,
  warrantyMonths?: number
): number | undefined {
  if (!purchaseDate || !warrantyMonths || warrantyMonths <= 0) return undefined
  return endOfDay(addMonths(purchaseDate, warrantyMonths))
}

/**
 * 计算保修状态、剩余天数与进度
 * @param item 物品（优先使用已落库的 warrantyEndAt）
 * @param base 基准时间，便于测试
 */
export function getWarrantyInfo(item: WarrantySource, base: number = Date.now()): WarrantyInfo {
  const endAt = item.warrantyEndAt ?? calcWarrantyEndAt(item.purchaseDate, item.warrantyMonths)
  if (!endAt) {
    return { state: 'none', percent: 0 }
  }

  const daysLeft = daysUntil(endAt, base)
  const state = daysLeft < 0 ? 'expired' : 'active'

  // 进度 = 已过去的保修时长 / 总保修时长
  let percent = 0
  if (item.purchaseDate && endAt > item.purchaseDate) {
    percent = ((base - item.purchaseDate) / (endAt - item.purchaseDate)) * 100
  } else if (state === 'expired') {
    percent = 100
  }
  percent = Math.min(100, Math.max(0, Math.round(percent)))

  return { endAt, daysLeft, state, percent }
}

/** 保修状态文案 */
export function warrantyStateLabel(state: WarrantyInfo['state']): string {
  if (state === 'active') return '保修中'
  if (state === 'expired') return '已过保'
  return '未填保修'
}

/** 保修截止日的展示文本，如「2026-06-01 到期」 */
export function warrantyEndLabel(item: WarrantySource): string {
  const endAt = item.warrantyEndAt ?? calcWarrantyEndAt(item.purchaseDate, item.warrantyMonths)
  if (!endAt) return '未设置保修'
  return `${shanghai(endAt).format('YYYY-MM-DD')} 到期`
}
