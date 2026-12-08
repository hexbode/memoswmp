/**
 * 导出备份云函数
 * 汇总当前用户的所有集合数据，生成 JSON 并上传云存储，返回 fileID
 * 前端拿到 fileID 后下载并通过 wx.shareFileMessage 转发到聊天
 */
const cloud = require('wx-server-sdk')
const crypto = require('crypto')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

const COLLECTIONS = ['items', 'attachments', 'records', 'reminders', 'settings']

function pad(value) {
  return String(value).padStart(2, '0')
}

/** 分页读取单个集合（云函数单页上限 100） */
async function fetchAll(collection, openid) {
  const result = []
  let skip = 0
  const pageSize = 100
  while (skip < 5000) {
    const response = await db
      .collection(collection)
      .where({ _openid: openid })
      .skip(skip)
      .limit(pageSize)
      .get()
    const list = response.data || []
    // 备份文件中不需要暴露系统字段 _openid，顶层只保留哈希
    result.push(...list.map(({ _openid, ...rest }) => rest))
    if (list.length < pageSize) break
    skip += pageSize
  }
  return result
}

exports.main = async () => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) throw new Error('缺少用户身份')

  const data = {}
  for (const collection of COLLECTIONS) {
    data[collection] = await fetchAll(collection, OPENID)
  }

  const now = Date.now()
  const date = new Date(now + 8 * 60 * 60 * 1000)
  const dateStr = `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
  const fileName = `life-keeper-backup-${dateStr}.json`

  const payload = {
    version: 1,
    exportedAt: now,
    // 只保存 openid 哈希，避免在备份文件中暴露完整 openid
    openidHash: crypto.createHash('sha256').update(OPENID).digest('hex').slice(0, 12),
    items: data.items,
    attachments: data.attachments,
    records: data.records,
    reminders: data.reminders,
    settings: data.settings[0] || null
  }

  const upload = await cloud.uploadFile({
    cloudPath: `exports/${OPENID}/${now}.json`,
    fileContent: Buffer.from(JSON.stringify(payload, null, 2), 'utf8')
  })

  return {
    fileID: upload.fileID,
    fileName,
    counts: {
      items: data.items.length,
      records: data.records.length,
      attachments: data.attachments.length,
      reminders: data.reminders.length
    }
  }
}
