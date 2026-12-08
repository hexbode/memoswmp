/**
 * 日期工具
 * 统一约定：
 * - 存储毫秒时间戳
 * - 所有自然日计算都按 Asia/Shanghai 时区，避免设备时区差异导致「剩余天数」跳变
 */
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import 'dayjs/locale/zh-cn'

dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(customParseFormat)
dayjs.locale('zh-cn')

/** 业务时区 */
export const TIME_ZONE = 'Asia/Shanghai'

/** 一天的毫秒数 */
export const DAY_MS = 24 * 60 * 60 * 1000

/** 按上海时区解析时间戳 */
export function shanghai(input?: dayjs.ConfigType): dayjs.Dayjs {
  return dayjs(input).tz(TIME_ZONE)
}

/** 当前时间戳 */
export function nowTs(): number {
  return Date.now()
}

/** 取某个时间戳所在自然日的开始时间 */
export function startOfDay(ts: number): number {
  return shanghai(ts).startOf('day').valueOf()
}

/** 取某个时间戳所在自然日的结束时间（23:59:59.999） */
export function endOfDay(ts: number): number {
  return shanghai(ts).endOf('day').valueOf()
}

/** 加 N 天（保留自然日语义） */
export function addDays(ts: number, days: number): number {
  return shanghai(ts).add(days, 'day').valueOf()
}

/**
 * 加 N 个自然月，月末自动对齐
 * 例：2024-01-31 + 1 个月 = 2024-02-29
 */
export function addMonths(ts: number, months: number): number {
  return shanghai(ts).add(months, 'month').valueOf()
}

/** 目标日期距今天还有几天（今天到期为 0，昨天为 -1） */
export function daysUntil(target: number, base: number = Date.now()): number {
  return shanghai(target).startOf('day').diff(shanghai(base).startOf('day'), 'day')
}

/** 时间戳转日期输入框的值（YYYY-MM-DD） */
export function toDateInput(ts?: number): string {
  if (!ts) return ''
  return shanghai(ts).format('YYYY-MM-DD')
}

/** 解析日期输入框的值（YYYY-MM-DD），非法值返回 undefined */
export function parseDateInput(value: string): number | undefined {
  if (!value) return undefined
  const parsed = dayjs.tz(value, 'YYYY-MM-DD', TIME_ZONE)
  return parsed.isValid() ? parsed.startOf('day').valueOf() : undefined
}

/** 格式化日期 YYYY-MM-DD */
export function formatDate(ts?: number, fallback = '未填写'): string {
  if (!ts) return fallback
  return shanghai(ts).format('YYYY-MM-DD')
}

/** 格式化月日，例如「6月1日」 */
export function formatMonthDay(ts: number): string {
  const d = shanghai(ts)
  return `${d.month() + 1}月${d.date()}日`
}

/** 取年份字符串 */
export function formatYear(ts?: number): string {
  if (!ts) return ''
  return shanghai(ts).format('YYYY')
}

/** 格式化日期时间 */
export function formatDateTime(ts?: number, fallback = '—'): string {
  if (!ts) return fallback
  return shanghai(ts).format('YYYY-MM-DD HH:mm')
}

/** 剩余天数文案 */
export function formatDaysLeft(days: number): string {
  if (days < 0) return `已过期 ${Math.abs(days)} 天`
  if (days === 0) return '今天到期'
  if (days === 1) return '明天到期'
  return `还有 ${days} 天`
}

/** 根据当前时间返回问候语 */
export function getGreeting(base: number = Date.now()): string {
  const hour = shanghai(base).hour()
  if (hour < 6) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

/** 星期文案，例如「周日」 */
export function formatWeekday(ts: number = Date.now()): string {
  return shanghai(ts).format('dddd')
}

/** 相对时间：今天 / 昨天 / M月D日 */
export function formatRelativeDay(ts: number, base: number = Date.now()): string {
  const diff = daysUntil(ts, base)
  if (diff === 0) return '今天'
  if (diff === -1) return '昨天'
  if (diff === 1) return '明天'
  return formatMonthDay(ts)
}

/** 批量推算未来 N 天的日期（用于日历导出等） */
export function nextOccurrences(from: number, cycleDays: number, count: number): number[] {
  const result: number[] = []
  let cursor = from
  for (let i = 0; i < count; i += 1) {
    cursor = endOfDay(addDays(cursor, cycleDays))
    result.push(cursor)
  }
  return result
}
