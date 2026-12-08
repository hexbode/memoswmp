/**
 * 展示层格式化工具
 */
import { BUILTIN_CATEGORIES, RECORD_TYPES } from '@/constants'
import type { CategoryOption, RecordType } from '@/types'

/** 金额格式化：1280 -> ¥1,280；空值显示占位符 */
export function formatMoney(value?: number, fallback = '—'): string {
  if (value === undefined || value === null || Number.isNaN(value)) return fallback
  const fixed = Math.round(value)
  return `¥${fixed.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`
}

/** 数量格式化 */
export function formatCount(value: number): string {
  return value > 99 ? '99+' : String(value)
}

/** 根据 key 查找分类配置，未匹配时回退到「其他」 */
export function getCategoryMeta(
  key: string,
  categories: CategoryOption[] = BUILTIN_CATEGORIES
): CategoryOption {
  return (
    categories.find((item) => item.key === key) ||
    BUILTIN_CATEGORIES.find((item) => item.key === key) ||
    BUILTIN_CATEGORIES[BUILTIN_CATEGORIES.length - 1]
  )
}

/** 记录类型展示配置 */
export function getRecordTypeMeta(type: RecordType): { value: RecordType; label: string; color: string } {
  return RECORD_TYPES.find((item) => item.value === type) ?? RECORD_TYPES[0]
}

/** 天数格式化为「N 天」 */
export function formatCycle(days: number): string {
  if (days % 365 === 0) return `${days / 365} 年`
  if (days % 30 === 0) return `${days / 30} 个月`
  return `${days} 天`
}

/** 文件大小格式化：1024 -> 1.0 KB */
export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '大小未知'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** 隐藏 openid 中间部分，仅用于设置页展示 */
export function maskOpenid(openid?: string): string {
  if (!openid) return '未登录'
  if (openid.length <= 10) return openid
  return `${openid.slice(0, 4)}****${openid.slice(-4)}`
}
