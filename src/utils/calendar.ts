/**
 * 手机日历兜底
 * 当用户拒绝订阅消息时，仍可以把到期日写入系统日历
 * 注意：每次写入都会触发系统确认弹窗，批量写入时必须串行
 */
import dayjs from 'dayjs'
import type { DueEntry } from '@/types'
import { formatDate } from './date'

/** 写入单个到期事件（默认当天 09:00 提醒） */
export function addDueToCalendar(entry: Pick<DueEntry, 'itemName' | 'title' | 'dueAt' | 'kind'>): Promise<void> {
  const startTime = dayjs(entry.dueAt).hour(9).minute(0).second(0).millisecond(0).valueOf()
  const title = `${entry.itemName} · ${entry.title}`
  return new Promise((resolve, reject) => {
    wx.addPhoneCalendar({
      title,
      startTime: Math.floor(startTime / 1000),
      alarm: true,
      description: `生活管家提醒：${formatDate(entry.dueAt)} ${
        entry.kind === 'warranty'
          ? '保修到期'
          : entry.kind === 'followup'
          ? '复诊提醒'
          : '保养到期'
      }`,
      success: () => resolve(),
      fail: (error) => reject(error)
    })
  })
}

/** 批量写入全部到期事件（不限制数量，串行等待用户确认） */
export async function addEntriesToCalendar(entries: DueEntry[]): Promise<number> {
  let success = 0
  for (const entry of entries) {
    try {
      await addDueToCalendar(entry)
      success += 1
    } catch (error) {
      // 单个取消或失败不影响后续
      console.warn('[calendar] 写入失败', error)
    }
  }
  return success
}
