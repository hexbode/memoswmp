/**
 * 备份文件校验与导入预演
 * 原则：
 * - 备份 JSON 必须带 version，当前仅支持 v1
 * - 单条脏数据跳过并计数，不因一条坏记录拒绝整个备份
 * - 导入按 _id 幂等：已存在则更新，不存在则新增
 * - 所有文档在导入前剥离 _openid，避免把旧用户归属带到新账号
 */
import type {
  Attachment,
  BackupPayload,
  BackupValidationResult,
  ImportCollectionPlan,
  ImportPlan,
  Item,
  MaintenanceRecord,
  Reminder
} from '@/types'

/** 当前备份格式版本 */
export const BACKUP_VERSION = 1

/** 判断是否为普通对象 */
function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 安全转数字 */
function toNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const result = Number(value)
  return Number.isFinite(result) ? result : undefined
}

/** 归一化物品 */
function normalizeItem(raw: unknown): Item | null {
  if (!isRecord(raw)) return null
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name) return null
  return {
    _id: typeof raw._id === 'string' ? raw._id : undefined,
    name,
    category: typeof raw.category === 'string' && raw.category ? raw.category : 'other',
    brand: typeof raw.brand === 'string' ? raw.brand : undefined,
    model: typeof raw.model === 'string' ? raw.model : undefined,
    purchaseDate: toNumber(raw.purchaseDate),
    purchasePrice: toNumber(raw.purchasePrice),
    warrantyMonths: Math.max(0, Math.floor(toNumber(raw.warrantyMonths) ?? 0)),
    warrantyEndAt: toNumber(raw.warrantyEndAt),
    status: raw.status === 'archived' ? 'archived' : 'active',
    coverFileID: typeof raw.coverFileID === 'string' ? raw.coverFileID : undefined,
    note: typeof raw.note === 'string' ? raw.note : undefined,
    lastMaintainedAt: toNumber(raw.lastMaintainedAt),
    createdAt: toNumber(raw.createdAt),
    updatedAt: toNumber(raw.updatedAt)
  }
}

/** 归一化附件 */
function normalizeAttachment(raw: unknown): Attachment | null {
  if (!isRecord(raw)) return null
  if (typeof raw.itemId !== 'string' || typeof raw.fileID !== 'string') return null
  return {
    _id: typeof raw._id === 'string' ? raw._id : undefined,
    itemId: raw.itemId,
    recordId: typeof raw.recordId === 'string' ? raw.recordId : undefined,
    fileID: raw.fileID,
    thumbFileID: typeof raw.thumbFileID === 'string' ? raw.thumbFileID : undefined,
    type: raw.type === 'invoice' || raw.type === 'manual' ? raw.type : 'photo',
    name: typeof raw.name === 'string' ? raw.name : undefined,
    url: typeof raw.url === 'string' ? raw.url : undefined,
    width: toNumber(raw.width),
    height: toNumber(raw.height),
    size: toNumber(raw.size),
    createdAt: toNumber(raw.createdAt)
  }
}

/** 归一化记录 */
function normalizeRecord(raw: unknown): MaintenanceRecord | null {
  if (!isRecord(raw)) return null
  if (typeof raw.itemId !== 'string') return null
  const date = toNumber(raw.date)
  if (!date) return null
  return {
    _id: typeof raw._id === 'string' ? raw._id : undefined,
    itemId: raw.itemId,
    type:
      raw.type === 'repair' ||
      raw.type === 'replace' ||
      raw.type === 'clean' ||
      raw.type === 'visit'
        ? raw.type
        : 'maintain',
    date,
    cost: toNumber(raw.cost),
    note: typeof raw.note === 'string' ? raw.note : undefined,
    attachmentIds: Array.isArray(raw.attachmentIds)
      ? raw.attachmentIds.filter((id: unknown) => typeof id === 'string')
      : [],
    followupAt: toNumber(raw.followupAt),
    followupAdvanceDays: toNumber(raw.followupAdvanceDays),
    createdAt: toNumber(raw.createdAt),
    updatedAt: toNumber(raw.updatedAt)
  }
}

/** 归一化提醒 */
function normalizeReminder(raw: unknown): Reminder | null {
  if (!isRecord(raw)) return null
  if (typeof raw.itemId !== 'string') return null
  const nextDueAt = toNumber(raw.nextDueAt)
  if (!nextDueAt) return null
  return {
    _id: typeof raw._id === 'string' ? raw._id : undefined,
    itemId: raw.itemId,
    kind:
      raw.kind === 'warranty'
        ? 'warranty'
        : raw.kind === 'followup'
        ? 'followup'
        : 'maintain',
    recordId: typeof raw.recordId === 'string' ? raw.recordId : undefined,
    title: typeof raw.title === 'string' ? raw.title : undefined,
    cycleDays: Math.max(0, Math.floor(toNumber(raw.cycleDays) ?? 0)),
    nextDueAt,
    advanceDays: Math.max(0, Math.floor(toNumber(raw.advanceDays) ?? 7)),
    enabled: raw.enabled !== false,
    lastDoneAt: toNumber(raw.lastDoneAt),
    notifyState:
      raw.notifyState === 'sent' || raw.notifyState === 'done' || raw.notifyState === 'ignored'
        ? raw.notifyState
        : 'pending',
    lastNotifyAt: toNumber(raw.lastNotifyAt),
    createdAt: toNumber(raw.createdAt),
    updatedAt: toNumber(raw.updatedAt)
  }
}

/** 校验并归一化备份文件 */
export function validateBackup(raw: unknown): BackupValidationResult {
  const counts = { items: 0, attachments: 0, records: 0, reminders: 0 }
  if (!isRecord(raw)) {
    return { ok: false, message: '文件内容不是有效的备份对象', counts }
  }
  if (raw.version !== BACKUP_VERSION) {
    return {
      ok: false,
      message: `备份版本不支持：期望 v${BACKUP_VERSION}，实际 ${String(raw.version ?? '未标注')}`,
      counts
    }
  }

  const itemsRaw = Array.isArray(raw.items) ? raw.items : []
  const attachmentsRaw = Array.isArray(raw.attachments) ? raw.attachments : []
  const recordsRaw = Array.isArray(raw.records) ? raw.records : []
  const remindersRaw = Array.isArray(raw.reminders) ? raw.reminders : []

  const items = itemsRaw.map(normalizeItem).filter((item): item is Item => Boolean(item))
  const attachments = attachmentsRaw
    .map(normalizeAttachment)
    .filter((item): item is Attachment => Boolean(item))
  const records = recordsRaw
    .map(normalizeRecord)
    .filter((item): item is MaintenanceRecord => Boolean(item))
  const reminders = remindersRaw
    .map(normalizeReminder)
    .filter((item): item is Reminder => Boolean(item))

  const skipped =
    itemsRaw.length -
    items.length +
    (attachmentsRaw.length - attachments.length) +
    (recordsRaw.length - records.length) +
    (remindersRaw.length - reminders.length)

  if (!items.length && !records.length && !reminders.length && !attachments.length && skipped === 0) {
    return { ok: false, message: '备份文件中没有任何物品、记录或提醒数据', counts }
  }

  counts.items = items.length
  counts.attachments = attachments.length
  counts.records = records.length
  counts.reminders = reminders.length

  const payload: BackupPayload = {
    version: BACKUP_VERSION,
    exportedAt: toNumber(raw.exportedAt) ?? Date.now(),
    openidHash: typeof raw.openidHash === 'string' ? raw.openidHash : undefined,
    items,
    attachments,
    records,
    reminders,
    settings: isRecord(raw.settings)
      ? {
          defaultAdvanceDays: Math.max(
            0,
            Math.floor(toNumber(raw.settings.defaultAdvanceDays) ?? 7)
          ),
          categories: Array.isArray(raw.settings.categories)
            ? raw.settings.categories.filter(
                (item: unknown) =>
                  isRecord(item) && typeof item.key === 'string' && typeof item.label === 'string'
              )
            : [],
          reminderChannel:
            raw.settings.reminderChannel === 'calendar' ||
            raw.settings.reminderChannel === 'inApp'
              ? raw.settings.reminderChannel
              : 'subscribe'
        }
      : null
  }

  return {
    ok: true,
    message: `读取到 ${counts.items} 件物品、${counts.records} 条记录、${counts.reminders} 条提醒${
      skipped ? `，跳过 ${skipped} 条无效数据` : ''
    }`,
    payload,
    counts
  }
}

/** 现有数据 id 集合，用于判断新增/更新 */
export interface ExistingIdSets {
  items: Set<string>
  attachments: Set<string>
  records: Set<string>
  reminders: Set<string>
  hasSettings: boolean
}

/** 单个集合的导入计划 */
function planCollection(
  docs: Array<{ _id?: string }>,
  existing: Set<string>
): ImportCollectionPlan {
  let create = 0
  let update = 0
  docs.forEach((doc) => {
    if (doc._id && existing.has(doc._id)) update += 1
    else create += 1
  })
  return { create, update, skipped: 0 }
}

/** 预演导入结果（不写入数据库） */
export function planImport(payload: BackupPayload, existing: ExistingIdSets): ImportPlan {
  return {
    items: planCollection(payload.items, existing.items),
    attachments: planCollection(payload.attachments, existing.attachments),
    records: planCollection(payload.records, existing.records),
    reminders: planCollection(payload.reminders, existing.reminders),
    settings: payload.settings ? (existing.hasSettings ? 'update' : 'create') : 'none'
  }
}

/** 把导入计划转成可展示的短句 */
export function describeImportPlan(plan: ImportPlan): string {
  const line = (name: string, item: ImportCollectionPlan) =>
    `${name}：新增 ${item.create}，覆盖 ${item.update}`
  return [
    line('物品', plan.items),
    line('记录', plan.records),
    line('提醒', plan.reminders),
    line('附件', plan.attachments),
    plan.settings === 'none'
      ? '设置：保持原样'
      : `设置：${plan.settings === 'update' ? '覆盖' : '新建'}`
  ].join('\n')
}
