/**
 * 每日提醒云函数（定时触发）
 *
 * 任务：
 * 1. 扫描进入提醒窗口的保养提醒（reminders.nextDueAt）
 * 2. 扫描进入提醒窗口的保修到期（items.warrantyEndAt，保修提醒不落库）
 * 3. 有订阅消息模板且用户仍有额度时发送服务通知
 *
 * 说明：
 * - 定时任务是系统级任务，需要处理所有用户，因此不能只查单个 openid；
 *   但每条消息只发给数据所属的 _openid，不存在越权。
 * - 模板字段名（thing1/date2/thing3）必须与小程序后台申请的模板一致，
 *   如不一致请同步修改 buildMessageData。
 * - 模板 ID 建议通过云函数环境变量注入，避免把敏感配置提交到代码库。
 */
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

const DAY_MS = 24 * 60 * 60 * 1000
const TZ_OFFSET = 8 * 60 * 60 * 1000
/** 最多提前 30 天提醒，与前端选项保持一致 */
const MAX_ADVANCE_DAYS = 30
/** 订阅消息模板 ID：优先读环境变量，其次读这里 */
const TEMPLATE_IDS = {
  warranty: process.env.WARRANTY_TEMPLATE_ID || '',
  maintain: process.env.MAINTAIN_TEMPLATE_ID || ''
}
/** 正式环境为 formal；开发调试可设为 developer 或 trial */
const MINIPROGRAM_STATE = process.env.MINIPROGRAM_STATE || 'formal'

function pad(value) {
  return String(value).padStart(2, '0')
}

/** 上海时区 00:00:00 */
function startOfDay(ts) {
  return Math.floor((ts + TZ_OFFSET) / DAY_MS) * DAY_MS - TZ_OFFSET
}

/** 上海时区 23:59:59.999 */
function endOfDay(ts) {
  return startOfDay(ts) + DAY_MS - 1
}

/** 格式化为 YYYY-MM-DD（上海时区） */
function formatDate(ts) {
  const date = new Date(ts + TZ_OFFSET)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** 分页查询全部匹配文档（云函数单页上限 100） */
async function queryAll(collection, where) {
  const result = []
  let skip = 0
  const pageSize = 100
  const hasCondition = where && Object.keys(where).length > 0
  while (skip < 2000) {
    let query = db.collection(collection)
    if (hasCondition) query = query.where(where)
    const response = await query.skip(skip).limit(pageSize).get()
    const list = response.data || []
    result.push(...list)
    if (list.length < pageSize) break
    skip += pageSize
  }
  return result
}

/** 按 id 批量查询物品 */
async function fetchItemsByIds(ids) {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  const result = []
  for (let index = 0; index < unique.length; index += 100) {
    const chunk = unique.slice(index, index + 100)
    if (!chunk.length) continue
    const response = await db
      .collection('items')
      .where({ _id: _.in(chunk) })
      .limit(100)
      .get()
    result.push(...(response.data || []))
  }
  return result
}

/** 读取用户订阅额度 */
async function getQuotaDoc(openid) {
  const response = await db
    .collection('subscribe_quota')
    .where({ _openid: openid })
    .limit(1)
    .get()
  return response.data[0] || null
}

/** 消耗一次额度 */
async function consumeQuota(quotaDoc) {
  if (!quotaDoc || quotaDoc.quota <= 0) return
  await db
    .collection('subscribe_quota')
    .doc(quotaDoc._id)
    .update({
      data: { quota: _.inc(-1), updatedAt: Date.now() }
    })
}

/** 43101 等错误后清零额度 */
async function clearQuota(quotaDoc) {
  if (!quotaDoc) return
  await db
    .collection('subscribe_quota')
    .doc(quotaDoc._id)
    .update({ data: { quota: 0, updatedAt: Date.now() } })
}

/** 组装订阅消息内容 */
function buildMessageData(kind, item, dueAt, reminderTitle) {
  if (kind === 'warranty') {
    return {
      thing1: { value: String(item.name).slice(0, 20) },
      date2: { value: formatDate(dueAt) },
      thing3: { value: '保修即将到期，记得检查或延保' }
    }
  }
  return {
    thing1: { value: String(item.name).slice(0, 20) },
    date2: { value: formatDate(dueAt) },
    thing3: { value: String(reminderTitle || '保养到期，记得处理').slice(0, 20) }
  }
}

/**
 * 尝试发送订阅消息
 * 返回状态：sent / skipped(无模板) / no-quota / failed
 */
async function sendSubscribeMessage(options) {
  const { openid, kind, item, dueAt, reminderTitle } = options
  const templateId = TEMPLATE_IDS[kind]
  if (!templateId) return { status: 'skipped' }

  const quotaDoc = await getQuotaDoc(openid)
  if (!quotaDoc || quotaDoc.quota <= 0) return { status: 'no-quota' }

  try {
    await cloud.openapi.subscribeMessage.send({
      touser: openid,
      templateId,
      page: `pages/item-detail/index?id=${item._id}`,
      data: buildMessageData(kind, item, dueAt, reminderTitle),
      miniprogramState: MINIPROGRAM_STATE
    })
    await consumeQuota(quotaDoc)
    return { status: 'sent' }
  } catch (error) {
    const errCode = error && (error.errCode || error.errcode)
    if (Number(errCode) === 43101) {
      // 用户已拒收 / 没有订阅次数，清零并降级为应用内提醒
      await clearQuota(quotaDoc)
    }
    console.error('[dailyNotify] 订阅消息发送失败', errCode, error && error.errMsg)
    return { status: 'failed', errCode }
  }
}

exports.main = async () => {
  const now = Date.now()
  const todayStart = startOfDay(now)
  const todayStr = formatDate(now)
  const stats = {
    templateConfigured: Boolean(TEMPLATE_IDS.warranty || TEMPLATE_IDS.maintain),
    dueReminders: 0,
    dueWarranty: 0,
    sent: 0,
    skipped: 0,
    noQuota: 0,
    failed: 0
  }

  /* ---------- 1. 保养提醒 ---------- */
  const reminderScanLimit = endOfDay(now + MAX_ADVANCE_DAYS * DAY_MS)
  const reminders = await queryAll('reminders', {
    enabled: true,
    notifyState: _.nin(['sent', 'done']),
    nextDueAt: _.lte(reminderScanLimit)
  })

  const items = await fetchItemsByIds(reminders.map((reminder) => reminder.itemId))
  const itemMap = new Map(items.map((item) => [item._id, item]))

  for (const reminder of reminders) {
    const item = itemMap.get(reminder.itemId)
    if (!item || item._openid !== reminder._openid || item.status !== 'active') continue
    const advanceDays =
      Number.isFinite(reminder.advanceDays) && reminder.advanceDays >= 0
        ? reminder.advanceDays
        : 7
    if (reminder.nextDueAt > endOfDay(now + advanceDays * DAY_MS)) continue

    stats.dueReminders += 1
    const result = await sendSubscribeMessage({
      openid: reminder._openid,
      kind: 'maintain',
      item,
      dueAt: reminder.nextDueAt,
      reminderTitle: reminder.title
    })

    if (result.status === 'sent') {
      stats.sent += 1
      await db
        .collection('reminders')
        .doc(reminder._id)
        .update({ data: { notifyState: 'sent', lastNotifyAt: now } })
    } else if (result.status === 'no-quota') {
      stats.noQuota += 1
    } else if (result.status === 'failed') {
      stats.failed += 1
    } else {
      stats.skipped += 1
    }
  }

  /* ---------- 2. 保修到期 ---------- */
  const warrantyScanLimit = endOfDay(now + MAX_ADVANCE_DAYS * DAY_MS)
  const warrantyItems = await queryAll('items', {
    status: 'active',
    warrantyEndAt: _.gte(todayStart).and(_.lte(warrantyScanLimit))
  })

  // 每个用户可能设置了不同的提前天数
  const settingsList = await queryAll('settings', {})
  const advanceMap = new Map(
    settingsList.map((setting) => [setting._openid, setting.defaultAdvanceDays || 7])
  )

  for (const item of warrantyItems) {
    const advanceDays = advanceMap.get(item._openid) || 7
    if (item.warrantyEndAt > endOfDay(now + advanceDays * DAY_MS)) continue
    // 同一保修周期只提醒一次；修改保修信息时前端会清空该标记
    if (item.warrantyNotifiedOn) continue

    stats.dueWarranty += 1
    const result = await sendSubscribeMessage({
      openid: item._openid,
      kind: 'warranty',
      item,
      dueAt: item.warrantyEndAt
    })

    if (result.status === 'sent') {
      stats.sent += 1
      await db
        .collection('items')
        .doc(item._id)
        .update({ data: { warrantyNotifiedOn: todayStr, updatedAt: now } })
    } else if (result.status === 'no-quota') {
      stats.noQuota += 1
    } else if (result.status === 'failed') {
      stats.failed += 1
    } else {
      stats.skipped += 1
    }
  }

  console.log('[dailyNotify] 执行完成', stats)
  return { success: true, stats }
}
