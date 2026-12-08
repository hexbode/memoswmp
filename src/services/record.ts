/**
 * 维修/保养记录数据访问
 */
import type { MaintenanceRecord, RecordType } from '@/types'
import { COLLECTIONS } from '@/constants'
import { ensureOpenid } from './cloud'
import { addDoc, fetchAll, removeDoc, updateDoc } from './db'
import { deleteAttachmentsByRecord } from './attachment'
import { removeFollowupReminderForRecord } from './reminder'

/** 记录表单数据 */
export interface RecordDraft {
  itemId: string
  type: RecordType
  date: number
  cost?: number
  note?: string
  attachmentIds?: string[]
  /** 复诊日期（仅就诊记录） */
  followupAt?: number
  /** 复诊提前提醒天数 */
  followupAdvanceDays?: number
}

/** 拉取某个物品的全部记录，按日期倒序 */
export async function fetchRecords(itemId: string): Promise<MaintenanceRecord[]> {
  const openid = await ensureOpenid()
  const list = await fetchAll<MaintenanceRecord>(COLLECTIONS.records, {
    _openid: openid,
    itemId
  })
  return list.sort((a, b) => b.date - a.date)
}

/** 新增记录 */
export async function createRecord(draft: RecordDraft): Promise<MaintenanceRecord> {
  const timestamp = Date.now()
  const data: MaintenanceRecord = {
    itemId: draft.itemId,
    type: draft.type,
    date: draft.date,
    cost: draft.cost,
    note: draft.note?.trim() || undefined,
    attachmentIds: draft.attachmentIds ?? [],
    followupAt: draft.followupAt,
    followupAdvanceDays: draft.followupAdvanceDays,
    createdAt: timestamp,
    updatedAt: timestamp
  }
  const id = await addDoc(COLLECTIONS.records, data as unknown as Record<string, unknown>)
  return { ...data, _id: id }
}

/** 更新记录 */
export async function updateRecord(recordId: string, draft: RecordDraft): Promise<void> {
  await updateDoc(COLLECTIONS.records, recordId, {
    type: draft.type,
    date: draft.date,
    cost: draft.cost,
    note: draft.note?.trim() || undefined,
    attachmentIds: draft.attachmentIds ?? [],
    followupAt: draft.followupAt,
    followupAdvanceDays: draft.followupAdvanceDays,
    updatedAt: Date.now()
  })
}

/** 删除记录，同时清理其照片附件 */
export async function deleteRecord(record: MaintenanceRecord): Promise<void> {
  if (record._id) {
    await deleteAttachmentsByRecord(record._id)
    // 删除就诊记录时同步清理复诊提醒
    await removeFollowupReminderForRecord(record.itemId, record._id)
    await removeDoc(COLLECTIONS.records, record._id)
  }
}
