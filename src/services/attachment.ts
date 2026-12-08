/**
 * 附件数据访问
 */
import type { Attachment } from '@/types'
import { COLLECTIONS } from '@/constants'
import { ensureOpenid } from './cloud'
import { addDoc, fetchAll, removeDoc } from './db'

/** 新增附件记录 */
export async function createAttachment(
  attachment: Omit<Attachment, '_id' | '_openid' | 'createdAt'>
): Promise<Attachment> {
  const data = { ...attachment, createdAt: Date.now() }
  const id = await addDoc(COLLECTIONS.attachments, data as Record<string, unknown>)
  return { ...data, _id: id }
}

/** 拉取某个物品下的全部附件 */
export async function fetchAttachments(itemId: string): Promise<Attachment[]> {
  const openid = await ensureOpenid()
  const list = await fetchAll<Attachment>(COLLECTIONS.attachments, {
    _openid: openid,
    itemId
  })
  return list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
}

/** 拉取某条记录下的附件 */
export async function fetchAttachmentsByRecord(recordId: string): Promise<Attachment[]> {
  const openid = await ensureOpenid()
  return fetchAll<Attachment>(COLLECTIONS.attachments, {
    _openid: openid,
    recordId
  })
}

/** 拉取当前用户全部说明书（含在线链接），用于说明书库 */
export async function fetchAllManuals(): Promise<Attachment[]> {
  const openid = await ensureOpenid()
  const list = await fetchAll<Attachment>(COLLECTIONS.attachments, { _openid: openid })
  return list
    .filter((item) => item.type === 'manual')
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
}

/** 删除一张附件：先删云存储文件，再删数据库记录 */
export async function deleteAttachment(attachment: Attachment): Promise<void> {
  const fileList = [attachment.fileID, attachment.thumbFileID].filter(
    (fileID): fileID is string => Boolean(fileID)
  )
  if (fileList.length) {
    try {
      await wx.cloud.deleteFile({ fileList })
    } catch (error) {
      console.warn('[attachment] 云存储文件删除失败，继续删除记录', error)
    }
  }
  if (attachment._id) {
    await removeDoc(COLLECTIONS.attachments, attachment._id)
  }
}

/** 删除某条记录下的全部附件（照片） */
export async function deleteAttachmentsByRecord(recordId: string): Promise<void> {
  const attachments = await fetchAttachmentsByRecord(recordId)
  for (const attachment of attachments) {
    await deleteAttachment(attachment)
  }
}
