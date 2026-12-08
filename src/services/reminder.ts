/**
 * 提醒规则与订阅额度数据访问
 * - 保养提醒通过 calcReminder 云函数统一计算 nextDueAt（云函数不可用时本地兜底）
 * - 订阅消息额度只能自行记账：授权 +1，发送成功 -1，43101 清零
 */
import type { Reminder, SubscribeQuota } from '@/types'
import { CLOUD_FUNCTIONS, COLLECTIONS } from '@/constants'
import { endOfDay } from '@/utils/date'
import { calcNextDueAt } from '@/utils/reminder'
import { callFunction, ensureOpenid } from './cloud'
import { addDoc, fetchAll, removeDoc, updateDoc } from './db'
import { touchItemMaintained } from './item'

/** 提醒表单数据 */
export interface ReminderDraft {
  itemId: string
  title?: string
  cycleDays: number
  advanceDays: number
  enabled: boolean
  lastDoneAt?: number
  purchaseDate?: number
}

/** 拉取当前用户全部提醒 */
export async function fetchReminders(): Promise<Reminder[]> {
  const openid = await ensureOpenid()
  const list = await fetchAll<Reminder>(COLLECTIONS.reminders, { _openid: openid })
  return list.sort((a, b) => a.nextDueAt - b.nextDueAt)
}

/** 读取某个物品的全部提醒（含复诊提醒） */
export async function fetchRemindersByItem(itemId: string): Promise<Reminder[]> {
  const openid = await ensureOpenid()
  return fetchAll<Reminder>(COLLECTIONS.reminders, {
    _openid: openid,
    itemId
  })
}

/** 读取某个物品的周期保养提醒（复诊提醒通过 fetchRemindersByItem 获取） */
export async function fetchReminderByItem(itemId: string): Promise<Reminder | undefined> {
  const list = await fetchRemindersByItem(itemId)
  return list.find((reminder) => reminder.kind === 'maintain')
}

/**
 * 保存就诊记录的复诊提醒
 * - 有复诊日期：新建或更新一条 kind=followup 的提醒
 * - 未填复诊日期：删除已有复诊提醒
 */
export async function saveFollowupReminder(params: {
  itemId: string
  recordId: string
  followupAt?: number
  advanceDays: number
}): Promise<void> {
  const { itemId, recordId, followupAt } = params
  const list = await fetchRemindersByItem(itemId)
  const existing = list.find(
    (reminder) => reminder.kind === 'followup' && reminder.recordId === recordId
  )

  if (!followupAt) {
    if (existing?._id) await removeDoc(COLLECTIONS.reminders, existing._id)
    return
  }

  const nextDueAt = endOfDay(followupAt)
  const advanceDays = Math.max(0, Math.floor(params.advanceDays || 0))
  const timestamp = Date.now()

  if (existing?._id) {
    // 复诊日期不变时保留原提醒状态，避免编辑记录导致重复推送或唤醒已完成的提醒
    const sameDate = existing.nextDueAt === nextDueAt
    await updateDoc(COLLECTIONS.reminders, existing._id, {
      title: '复诊提醒',
      cycleDays: 0,
      nextDueAt,
      advanceDays,
      enabled: sameDate ? existing.enabled : true,
      notifyState: sameDate ? existing.notifyState : 'pending',
      updatedAt: timestamp
    })
    return
  }

  await addDoc(COLLECTIONS.reminders, {
    itemId,
    recordId,
    kind: 'followup',
    title: '复诊提醒',
    cycleDays: 0,
    nextDueAt,
    advanceDays,
    enabled: true,
    notifyState: 'pending',
    createdAt: timestamp,
    updatedAt: timestamp
  })
}

/** 删除某条就诊记录关联的复诊提醒 */
export async function removeFollowupReminderForRecord(
  itemId: string,
  recordId: string
): Promise<void> {
  const list = await fetchRemindersByItem(itemId)
  const existing = list.find(
    (reminder) => reminder.kind === 'followup' && reminder.recordId === recordId
  )
  if (existing?._id) {
    await removeDoc(COLLECTIONS.reminders, existing._id)
  }
}

/** 完成复诊：关闭提醒，不再出现在待办中 */
export async function completeFollowupReminder(reminder: Reminder): Promise<void> {
  if (!reminder._id) return
  await updateDoc(COLLECTIONS.reminders, reminder._id, {
    enabled: false,
    notifyState: 'done',
    updatedAt: Date.now()
  })
}

/** 本地写入提醒（云函数不可用时的兜底路径） */
async function upsertReminderLocally(
  draft: ReminderDraft,
  existing?: Reminder
): Promise<Reminder> {
  const nextDueAt = calcNextDueAt({
    lastDoneAt: draft.lastDoneAt,
    purchaseDate: draft.purchaseDate,
    cycleDays: draft.cycleDays
  }) as number
  const timestamp = Date.now()

  if (existing?._id) {
    await updateDoc(COLLECTIONS.reminders, existing._id, {
      title: draft.title?.trim() || undefined,
      cycleDays: draft.cycleDays,
      nextDueAt,
      advanceDays: draft.advanceDays,
      enabled: draft.enabled,
      lastDoneAt: draft.lastDoneAt,
      notifyState: 'pending',
      updatedAt: timestamp
    })
    return {
      ...existing,
      title: draft.title?.trim() || undefined,
      cycleDays: draft.cycleDays,
      nextDueAt,
      advanceDays: draft.advanceDays,
      enabled: draft.enabled,
      lastDoneAt: draft.lastDoneAt,
      notifyState: 'pending',
      updatedAt: timestamp
    }
  }

  const data: Reminder = {
    itemId: draft.itemId,
    kind: 'maintain',
    title: draft.title?.trim() || undefined,
    cycleDays: draft.cycleDays,
    nextDueAt,
    advanceDays: draft.advanceDays,
    enabled: draft.enabled,
    lastDoneAt: draft.lastDoneAt,
    notifyState: 'pending',
    createdAt: timestamp,
    updatedAt: timestamp
  }
  const id = await addDoc(COLLECTIONS.reminders, data as unknown as Record<string, unknown>)
  return { ...data, _id: id }
}

/**
 * 保存保养提醒
 * 优先调用云函数计算 nextDueAt，调用失败时退回本地计算，保证功能可用
 */
export async function saveReminder(
  draft: ReminderDraft,
  existing?: Reminder
): Promise<Reminder> {
  try {
    const result = await callFunction<{ reminderId: string; nextDueAt: number }>(
      CLOUD_FUNCTIONS.calcReminder,
      {
        itemId: draft.itemId,
        title: draft.title,
        cycleDays: draft.cycleDays,
        advanceDays: draft.advanceDays,
        enabled: draft.enabled,
        lastDoneAt: draft.lastDoneAt,
        purchaseDate: draft.purchaseDate
      }
    )
    const timestamp = Date.now()
    if (existing?._id) {
      if (result.reminderId && result.reminderId !== existing._id) {
        // 云函数返回了新建的提醒，删除本地旧记录，避免重复
        await removeDoc(COLLECTIONS.reminders, existing._id)
      }
      return {
        ...existing,
        _id: result.reminderId || existing._id,
        title: draft.title?.trim() || undefined,
        cycleDays: draft.cycleDays,
        nextDueAt: result.nextDueAt,
        advanceDays: draft.advanceDays,
        enabled: draft.enabled,
        lastDoneAt: draft.lastDoneAt,
        notifyState: 'pending',
        updatedAt: timestamp
      }
    }
    return {
      _id: result.reminderId,
      itemId: draft.itemId,
      kind: 'maintain',
      title: draft.title?.trim() || undefined,
      cycleDays: draft.cycleDays,
      nextDueAt: result.nextDueAt,
      advanceDays: draft.advanceDays,
      enabled: draft.enabled,
      lastDoneAt: draft.lastDoneAt,
      notifyState: 'pending',
      createdAt: timestamp,
      updatedAt: timestamp
    }
  } catch (error) {
    console.warn('[reminder] 云函数不可用，使用本地计算兜底', error)
    return upsertReminderLocally(draft, existing)
  }
}

/** 完成一次保养：下次到期日自动顺延一个周期 */
export async function completeReminder(
  reminder: Reminder,
  base: number = Date.now()
): Promise<Reminder> {
  if (!reminder._id) throw new Error('提醒未保存，无法标记完成')
  const nextDueAt = calcNextDueAt({
    lastDoneAt: base,
    cycleDays: reminder.cycleDays
  }) as number
  await updateDoc(COLLECTIONS.reminders, reminder._id, {
    lastDoneAt: base,
    nextDueAt,
    notifyState: 'pending',
    enabled: true,
    updatedAt: Date.now()
  })
  await touchItemMaintained(reminder.itemId, base)
  return {
    ...reminder,
    lastDoneAt: base,
    nextDueAt,
    notifyState: 'pending',
    enabled: true,
    updatedAt: Date.now()
  }
}

/** 启用/停用提醒 */
export async function setReminderEnabled(reminderId: string, enabled: boolean): Promise<void> {
  await updateDoc(COLLECTIONS.reminders, reminderId, {
    enabled,
    notifyState: 'pending',
    updatedAt: Date.now()
  })
}

/** 删除提醒 */
export async function removeReminder(reminderId: string): Promise<void> {
  await removeDoc(COLLECTIONS.reminders, reminderId)
}

/** 读取订阅消息额度 */
export async function getSubscribeQuota(): Promise<number> {
  const openid = await ensureOpenid()
  const list = await fetchAll<SubscribeQuota>(COLLECTIONS.subscribeQuota, {
    _openid: openid
  })
  return list[0]?.quota ?? 0
}

/** 增加订阅额度（用户每授权一次 +1） */
export async function addSubscribeQuota(amount: number): Promise<number> {
  if (amount <= 0) return getSubscribeQuota()
  const openid = await ensureOpenid()
  const list = await fetchAll<SubscribeQuota>(COLLECTIONS.subscribeQuota, {
    _openid: openid
  })
  const current = list[0]
  const quota = (current?.quota ?? 0) + amount
  if (current?._id) {
    await updateDoc(COLLECTIONS.subscribeQuota, current._id, {
      quota,
      updatedAt: Date.now()
    })
  } else {
    await addDoc(COLLECTIONS.subscribeQuota, {
      quota,
      updatedAt: Date.now()
    })
  }
  return quota
}
