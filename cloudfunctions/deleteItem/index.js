/**
 * 删除物品云函数
 * 统一清理：云存储文件 -> 附件记录 -> 维修记录 -> 提醒 -> 物品
 * 放在云函数中执行，避免前端因存储权限不足而残留文件
 */
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

/** 分页读取附件 */
async function fetchAttachments(openid, itemId) {
  const result = []
  let skip = 0
  const pageSize = 100
  while (skip < 1000) {
    const response = await db
      .collection('attachments')
      .where({ _openid: openid, itemId })
      .skip(skip)
      .limit(pageSize)
      .get()
    const list = response.data || []
    result.push(...list)
    if (list.length < pageSize) break
    skip += pageSize
  }
  return result
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  const itemId = event && event.itemId
  if (!OPENID) throw new Error('缺少用户身份')
  if (!itemId) throw new Error('缺少 itemId')

  // 校验归属
  const itemResult = await db.collection('items').doc(itemId).get()
  const item = itemResult.data
  if (!item || item._openid !== OPENID) {
    throw new Error('无权删除该物品')
  }

  // 1. 删除云存储文件（单次最多 50 个）
  const attachments = await fetchAttachments(OPENID, itemId)
  const fileList = []
  attachments.forEach((attachment) => {
    if (attachment.fileID) fileList.push(attachment.fileID)
    if (attachment.thumbFileID) fileList.push(attachment.thumbFileID)
  })
  for (let index = 0; index < fileList.length; index += 50) {
    const chunk = fileList.slice(index, index + 50)
    try {
      await cloud.deleteFile({ fileList: chunk })
    } catch (error) {
      // 文件可能已被手动清理，不阻塞后续数据库删除
      console.warn('[deleteItem] 删除文件失败', error)
    }
  }

  // 2. 删除关联数据
  await db.collection('attachments').where({ _openid: OPENID, itemId }).remove()
  await db.collection('records').where({ _openid: OPENID, itemId }).remove()
  await db.collection('reminders').where({ _openid: OPENID, itemId }).remove()

  // 3. 删除物品本身
  await db.collection('items').doc(itemId).remove()

  return {
    success: true,
    removedFiles: fileList.length,
    removedAttachments: attachments.length
  }
}
