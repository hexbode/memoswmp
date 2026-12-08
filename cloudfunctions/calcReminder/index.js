/**
 * 保养提醒计算云函数
 * 输入：itemId、cycleDays、advanceDays、lastDoneAt、purchaseDate
 * 输出：reminderId、nextDueAt
 *
 * 规则与前端 utils/reminder.ts 保持一致：
 * nextDueAt = (lastDoneAt || purchaseDate || now) + cycleDays 天，截止到当天 23:59:59（Asia/Shanghai）
 */
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

const DAY_MS = 24 * 60 * 60 * 1000
const TZ_OFFSET = 8 * 60 * 60 * 1000

/** 上海时区当天 00:00:00 */
function startOfDay(ts) {
  return Math.floor((ts + TZ_OFFSET) / DAY_MS) * DAY_MS - TZ_OFFSET
}

/** 上海时区当天 23:59:59.999 */
function endOfDay(ts) {
  return startOfDay(ts) + DAY_MS - 1
}

/** 计算下次到期时间 */
function calcNextDueAt(base, cycleDays) {
  return endOfDay(startOfDay(base) + cycleDays * DAY_MS)
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext()
  if (!OPENID) throw new Error('缺少用户身份')
  if (!event.itemId) throw new Error('缺少 itemId')

  // 校验物品归属，禁止操作他人数据
  const itemResult = await db.collection('items').doc(event.itemId).get()
  const item = itemResult.data
  if (!item || item._openid !== OPENID) {
    throw new Error('无权访问该物品')
  }

  const cycleDays = Math.max(0, Math.floor(Number(event.cycleDays) || 0))
  if (!cycleDays) throw new Error('周期天数无效')

  const lastDoneAt = Number(event.lastDoneAt) || 0
  const purchaseDate = Number(event.purchaseDate) || 0
  const base = lastDoneAt || purchaseDate || Date.now()
  const nextDueAt = calcNextDueAt(base, cycleDays)
  const title = typeof event.title === 'string' ? event.title.trim() : ''
  const advanceDays = Math.max(0, Math.floor(Number(event.advanceDays) || 7))
  const enabled = event.enabled !== false

  // P1 每个物品只维护一条周期保养提醒；复诊提醒通过 kind 区分
  const existing = await db
    .collection('reminders')
    .where({ _openid: OPENID, itemId: event.itemId, kind: 'maintain' })
    .limit(1)
    .get()

  let reminderId = ''
  if (existing.data.length) {
    reminderId = existing.data[0]._id
    await db
      .collection('reminders')
      .doc(reminderId)
      .update({
        data: {
          title: title || _.remove(),
          cycleDays,
          nextDueAt,
          advanceDays,
          enabled,
          lastDoneAt: lastDoneAt || null,
          notifyState: 'pending',
          updatedAt: Date.now()
        }
      })
  } else {
    const data = {
      // 云函数管理员写入不会自动补 _openid，必须显式写入，否则小程序端查不到
      _openid: OPENID,
      itemId: event.itemId,
      kind: 'maintain',
      cycleDays,
      nextDueAt,
      advanceDays,
      enabled,
      lastDoneAt: lastDoneAt || null,
      notifyState: 'pending',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    if (title) data.title = title
    const created = await db.collection('reminders').add({ data })
    reminderId = created._id
  }

  // 同步物品更新时间，列表排序会用到
  await db.collection('items').doc(event.itemId).update({
    data: { updatedAt: Date.now() }
  })

  return { reminderId, nextDueAt }
}
