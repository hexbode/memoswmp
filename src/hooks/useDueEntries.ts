/**
 * 到期条目 Hook
 * 页面统一通过这里获取「保修 + 保养」提醒，避免重复计算
 */
import { useMemo } from 'react'
import { useAppStore } from '@/store/useAppStore'
import { buildDueEntries, groupByState, pickActionable } from '@/utils/reminder'

export function useDueEntries() {
  const items = useAppStore((state) => state.items)
  const reminders = useAppStore((state) => state.reminders)
  const settings = useAppStore((state) => state.settings)

  return useMemo(() => {
    const all = buildDueEntries(items, reminders, settings)
    const grouped = groupByState(all)
    return {
      all,
      actionable: pickActionable(all),
      overdue: grouped.overdue,
      due: grouped.due,
      upcoming: grouped.upcoming,
      actionableCount: grouped.overdue.length + grouped.due.length
    }
  }, [items, reminders, settings])
}
