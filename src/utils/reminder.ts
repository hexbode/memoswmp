/**
 * 保养周期与到期条目构建
 */
import type { AppSettings, DueEntry, ItemSummary, Reminder } from '@/types'
import { addDays, daysUntil, endOfDay } from './date'
import { getWarrantyInfo } from './warranty'

/** 计算下一次保养到期时间 */
export function calcNextDueAt(params: {
  /** 上次完成时间，优先级最高 */
  lastDoneAt?: number
  /** 新物品没有完成记录时，以购买日期为基准 */
  purchaseDate?: number
  /** 周期天数 */
  cycleDays: number
  /** 基准时间，新建且无购买日期时使用 */
  baseNow?: number
}): number | undefined {
  const { lastDoneAt, purchaseDate, cycleDays, baseNow = Date.now() } = params
  if (!cycleDays || cycleDays <= 0) return undefined
  const base = lastDoneAt ?? purchaseDate ?? baseNow
  return endOfDay(addDays(base, cycleDays))
}

/** 判断到期状态 */
export function resolveDueState(daysLeft: number, advanceDays: number): DueEntry['state'] {
  if (daysLeft < 0) return 'overdue'
  if (daysLeft <= advanceDays) return 'due'
  return 'upcoming'
}

/**
 * 汇总「保修 + 保养」两类到期条目
 * - 保修条目不落库，直接由 warrantyEndAt 派生，避免重复数据
 * - 已归档物品、停用提醒不参与
 * - 结果按到期时间升序
 */
export function buildDueEntries(
  items: ItemSummary[],
  reminders: Reminder[],
  settings: Pick<AppSettings, 'defaultAdvanceDays'>,
  base: number = Date.now()
): DueEntry[] {
  const activeItems = items.filter((item) => item.status === 'active')
  const itemMap = new Map(activeItems.map((item) => [item._id, item]))
  const entries: DueEntry[] = []

  // 1. 保修到期
  activeItems.forEach((item) => {
    const info = getWarrantyInfo(item, base)
    if (!info.endAt || !item.purchaseDate) return
    const advanceDays = settings.defaultAdvanceDays
    const daysLeft = info.daysLeft ?? daysUntil(info.endAt, base)
    entries.push({
      key: `warranty_${item._id}`,
      itemId: item._id,
      itemName: item.name,
      category: item.category,
      kind: 'warranty',
      title: '保修到期',
      dueAt: info.endAt,
      daysLeft,
      advanceDays,
      state: resolveDueState(daysLeft, advanceDays)
    })
  })

  // 2. 周期保养
  reminders.forEach((reminder) => {
    if (!reminder.enabled) return
    const item = itemMap.get(reminder.itemId)
    if (!item) return
    const daysLeft = daysUntil(reminder.nextDueAt, base)
    entries.push({
      key: `reminder_${reminder._id ?? reminder.itemId}`,
      itemId: item._id,
      itemName: item.name,
      category: item.category,
      kind: reminder.kind,
      title:
        reminder.title || (reminder.kind === 'followup' ? '复诊提醒' : '保养提醒'),
      dueAt: reminder.nextDueAt,
      daysLeft,
      advanceDays: reminder.advanceDays,
      state: resolveDueState(daysLeft, reminder.advanceDays),
      reminderId: reminder._id,
      recordId: reminder.recordId,
      cycleDays: reminder.cycleDays
    })
  })

  return entries.sort((a, b) => a.dueAt - b.dueAt)
}

/** 首页只展示「已过期 + 已进入提醒窗口」的条目 */
export function pickActionable(entries: DueEntry[], limit = 3): DueEntry[] {
  return entries.filter((entry) => entry.state !== 'upcoming').slice(0, limit)
}

/** 提醒中心按状态分组 */
export function groupByState(entries: DueEntry[]): {
  overdue: DueEntry[]
  due: DueEntry[]
  upcoming: DueEntry[]
} {
  return {
    overdue: entries.filter((entry) => entry.state === 'overdue'),
    due: entries.filter((entry) => entry.state === 'due'),
    upcoming: entries.filter((entry) => entry.state === 'upcoming')
  }
}
