/**
 * 全局业务类型定义
 * 说明：所有时间字段均使用「毫秒时间戳」，时区统一按 Asia/Shanghai 计算与展示
 */

/** 物品状态：在用 / 已归档 */
export type ItemStatus = 'active' | 'archived'

/** 保养/维修/就诊记录类型 */
export type RecordType = 'repair' | 'maintain' | 'replace' | 'clean' | 'visit'

/** 附件类型：发票 / 实物照片 / 说明书 */
export type AttachmentType = 'invoice' | 'photo' | 'manual'

/** 提醒类型：保修到期 / 周期保养 / 就诊复诊 */
export type ReminderKind = 'warranty' | 'maintain' | 'followup'

/** 提醒处理状态 */
export type ReminderNotifyState = 'pending' | 'sent' | 'done' | 'ignored'

/** 提醒触达渠道 */
export type ReminderChannel = 'subscribe' | 'calendar' | 'inApp'

/** 分类配置（内置分类 + 用户自定义分类共用） */
export interface CategoryOption {
  /** 分类标识，内置分类为固定英文 key，自定义分类为 custom_ 前缀 */
  key: string
  /** 展示名称，例如「家电」 */
  label: string
  /** 主题色，用于图标底色与标签 */
  color: string
}

/** 物品档案 */
export interface Item {
  _id?: string
  _openid?: string
  /** 物品名称，如「客厅空调」 */
  name: string
  /** 分类 key */
  category: string
  brand?: string
  model?: string
  /** 购买/启用日期时间戳 */
  purchaseDate?: number
  /** 购买价格，用于统计（可空） */
  purchasePrice?: number
  /** 保修月数，0 表示无保修 */
  warrantyMonths: number
  /** 派生字段：保修截止时间戳（含当天 23:59:59） */
  warrantyEndAt?: number
  status: ItemStatus
  /** 封面图云存储 fileID */
  coverFileID?: string
  /** 备注，参与搜索 */
  note?: string
  /** 上次保养时间 */
  lastMaintainedAt?: number
  /** 保修提醒去重标记（YYYY-MM-DD），由云函数写入 */
  warrantyNotifiedOn?: string
  createdAt?: number
  updatedAt?: number
}

/** 本地搜索摘要：只保留列表与搜索需要的字段，减少缓存体积 */
export interface ItemSummary {
  _id: string
  name: string
  category: string
  brand?: string
  model?: string
  purchaseDate?: number
  warrantyEndAt?: number
  warrantyMonths: number
  coverFileID?: string
  status: ItemStatus
  note?: string
  updatedAt: number
}

/** 附件（发票、照片、说明书） */
export interface Attachment {
  _id?: string
  _openid?: string
  itemId: string
  /** 关联记录 id，发票等直接挂在物品下时为空 */
  recordId?: string
  /** 云存储 fileID */
  fileID: string
  /** 缩略图 fileID（400px 版本，仅图片有） */
  thumbFileID?: string
  type: AttachmentType
  /** 原始文件名（说明书等文件类附件使用） */
  name?: string
  /** 在线说明书链接；有值时表示链接型说明书，fileID 可为空 */
  url?: string
  width?: number
  height?: number
  size?: number
  createdAt?: number
}

/** 维修/保养/更换/清洁记录 */
export interface MaintenanceRecord {
  _id?: string
  _openid?: string
  itemId: string
  type: RecordType
  /** 发生日期时间戳 */
  date: number
  cost?: number
  note?: string
  attachmentIds?: string[]
  /** 复诊日期（仅就诊记录） */
  followupAt?: number
  /** 复诊提前提醒天数 */
  followupAdvanceDays?: number
  createdAt?: number
  updatedAt?: number
}

/** 保养提醒规则（保修提醒不落库，由 warrantyEndAt 反查） */
export interface Reminder {
  _id?: string
  _openid?: string
  itemId: string
  kind: ReminderKind
  /** 复诊提醒关联的就诊记录 id */
  recordId?: string
  /** 自定义提醒标题，如「清洗滤网」，为空时使用物品名称 */
  title?: string
  /** 保养周期天数 */
  cycleDays: number
  /** 下次到期时间戳 */
  nextDueAt: number
  /** 提前多少天提醒 */
  advanceDays: number
  enabled: boolean
  /** 上次完成时间 */
  lastDoneAt?: number
  notifyState: ReminderNotifyState
  /** 最近一次成功发送订阅消息的时间 */
  lastNotifyAt?: number
  createdAt?: number
  updatedAt?: number
}

/** 订阅消息额度（微信不提供查询接口，只能自行记账） */
export interface SubscribeQuota {
  _id?: string
  _openid?: string
  quota: number
  updatedAt: number
}

/** 用户偏好设置 */
export interface AppSettings {
  _id?: string
  _openid?: string
  /** 默认提前提醒天数 */
  defaultAdvanceDays: number
  /** 分类列表（内置 + 自定义） */
  categories: CategoryOption[]
  /** 默认提醒渠道 */
  reminderChannel: ReminderChannel
  updatedAt?: number
}

/** 保修状态信息 */
export interface WarrantyInfo {
  endAt?: number
  daysLeft?: number
  state: 'none' | 'active' | 'expired'
  /** 保修进度百分比（0-100），用于进度条 */
  percent: number
}

/** 到期条目：首页、提醒中心统一使用的视图模型 */
export interface DueEntry {
  /** 唯一 key，如 warranty_xxx / reminder_xxx */
  key: string
  itemId: string
  itemName: string
  category: string
  kind: ReminderKind
  /** 提醒标题：保养项可为「清洗滤网」，保修项为「保修到期」 */
  title: string
  dueAt: number
  daysLeft: number
  advanceDays: number
  state: 'overdue' | 'due' | 'upcoming'
  reminderId?: string
  /** 复诊提醒关联的记录 id */
  recordId?: string
  cycleDays?: number
}

/** 备份文件结构（JSON 顶层字段） */
export interface BackupPayload {
  version: number
  exportedAt: number
  openidHash?: string
  items: Item[]
  attachments: Attachment[]
  records: MaintenanceRecord[]
  reminders: Reminder[]
  settings?: Omit<AppSettings, '_openid'> | null
}

/** 备份校验结果 */
export interface BackupValidationResult {
  ok: boolean
  message: string
  payload?: BackupPayload
  counts: {
    items: number
    attachments: number
    records: number
    reminders: number
  }
}

/** 单个集合的导入计划 */
export interface ImportCollectionPlan {
  create: number
  update: number
  skipped: number
}

/** 导入预演结果：先展示给用户确认，再真正写入 */
export interface ImportPlan {
  items: ImportCollectionPlan
  attachments: ImportCollectionPlan
  records: ImportCollectionPlan
  reminders: ImportCollectionPlan
  settings: 'create' | 'update' | 'none'
}

/** 通用云端文档的更新时间字段 */
export interface TimestampedDoc {
  createdAt?: number
  updatedAt?: number
}
