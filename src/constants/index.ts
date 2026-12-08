import type { AttachmentType, CategoryOption, RecordType } from '@/types'

/** 云数据库集合名 */
export const COLLECTIONS = {
  items: 'items',
  attachments: 'attachments',
  records: 'records',
  reminders: 'reminders',
  subscribeQuota: 'subscribe_quota',
  settings: 'settings'
} as const

/** 云函数名 */
export const CLOUD_FUNCTIONS = {
  login: 'login',
  calcReminder: 'calcReminder',
  dailyNotify: 'dailyNotify',
  exportData: 'exportData',
  deleteItem: 'deleteItem'
} as const

/** 本地缓存 key */
export const STORAGE_KEYS = {
  openid: 'lk_openid',
  itemSummary: 'lk_item_summary',
  reminders: 'lk_reminders',
  settings: 'lk_settings',
  lastSyncAt: 'lk_last_sync_at'
} as const

/** 默认提前提醒天数 */
export const DEFAULT_ADVANCE_DAYS = 7

/** 单物品附件数量上限 */
export const MAX_ATTACHMENTS_PER_ITEM = 20

/** 单条记录照片数量上限 */
export const MAX_RECORD_PHOTOS = 5

/** 客户端分页拉取单页条数（小程序端上限 20） */
export const PAGE_SIZE = 20

/** 提前提醒天数可选项 */
export const ADVANCE_DAY_OPTIONS = [1, 3, 7, 15, 30]

/** 保修月数快捷选项 */
export const WARRANTY_PRESETS: Array<{ label: string; months: number }> = [
  { label: '1 年', months: 12 },
  { label: '2 年', months: 24 },
  { label: '3 年', months: 36 },
  { label: '5 年', months: 60 },
  { label: '10 年', months: 120 }
]

/** 保养周期快捷选项 */
export const CYCLE_PRESETS: Array<{ label: string; days: number }> = [
  { label: '30 天', days: 30 },
  { label: '90 天', days: 90 },
  { label: '半年', days: 180 },
  { label: '1 年', days: 365 }
]

/** 内置分类 */
export const BUILTIN_CATEGORIES: CategoryOption[] = [
  { key: 'appliance', label: '家电', color: '#3F7CFF' },
  { key: 'digital', label: '数码', color: '#7A5AF8' },
  { key: 'pet', label: '宠物', color: '#E08A3C' },
  { key: 'plant', label: '植物', color: '#3E9C5F' },
  { key: 'other', label: '其他', color: '#6B756F' }
]

/** 自定义分类可选色板 */
export const CUSTOM_CATEGORY_COLORS = [
  '#D05C7B',
  '#2F8F9D',
  '#B0892F',
  '#5B6BB5',
  '#8A5A3C',
  '#4C8A72'
]

/** 记录类型配置 */
export const RECORD_TYPES: Array<{ value: RecordType; label: string; color: string }> = [
  { value: 'repair', label: '维修', color: '#C65445' },
  { value: 'maintain', label: '保养', color: '#2F7D62' },
  { value: 'replace', label: '更换', color: '#B0892F' },
  { value: 'clean', label: '清洁', color: '#3F7CFF' },
  { value: 'visit', label: '就诊', color: '#7A5AF8' }
]

/** 附件类型配置 */
export const ATTACHMENT_TYPES: Array<{ value: AttachmentType; label: string }> = [
  { value: 'invoice', label: '发票' },
  { value: 'photo', label: '照片' },
  { value: 'manual', label: '说明书' }
]

/** 物品状态选项 */
export const ITEM_STATUS_OPTIONS: Array<{ value: 'active' | 'archived'; label: string }> = [
  { value: 'active', label: '在用' },
  { value: 'archived', label: '已归档' }
]

/** 保修状态展示文案 */
export const WARRANTY_STATE_LABELS = {
  none: '未填保修',
  active: '保修中',
  expired: '已过保'
} as const

/** 提醒渠道展示文案 */
export const REMINDER_CHANNEL_LABELS = {
  subscribe: '订阅消息优先',
  calendar: '手机日历优先',
  inApp: '仅应用内提醒'
} as const
