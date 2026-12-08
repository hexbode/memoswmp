/**
 * 用户偏好设置
 */
import type { AppSettings } from '@/types'
import { BUILTIN_CATEGORIES, COLLECTIONS, DEFAULT_ADVANCE_DAYS } from '@/constants'
import { ensureOpenid } from './cloud'
import { addDoc, fetchAll, updateDoc } from './db'

/** 默认设置 */
export function createDefaultSettings(): AppSettings {
  return {
    defaultAdvanceDays: DEFAULT_ADVANCE_DAYS,
    categories: [...BUILTIN_CATEGORIES],
    reminderChannel: 'subscribe',
    updatedAt: Date.now()
  }
}

/** 合并内置分类与用户自定义分类（按 key 去重，内置分类始终保留） */
export function mergeCategories(stored: AppSettings['categories'] = []): AppSettings['categories'] {
  const map = new Map<string, AppSettings['categories'][number]>()
  BUILTIN_CATEGORIES.forEach((category) => map.set(category.key, category))
  stored.forEach((category) => {
    if (category && category.key && category.label) {
      map.set(category.key, category)
    }
  })
  return Array.from(map.values())
}

/** 拉取设置，不存在时自动创建 */
export async function fetchSettings(): Promise<AppSettings> {
  const openid = await ensureOpenid()
  const list = await fetchAll<AppSettings>(COLLECTIONS.settings, { _openid: openid })
  const current = list[0]
  if (current?._id) {
    return {
      ...current,
      categories: mergeCategories(current.categories),
      defaultAdvanceDays: current.defaultAdvanceDays ?? DEFAULT_ADVANCE_DAYS,
      reminderChannel: current.reminderChannel ?? 'subscribe'
    }
  }

  const data = createDefaultSettings()
  const id = await addDoc(COLLECTIONS.settings, {
    defaultAdvanceDays: data.defaultAdvanceDays,
    categories: data.categories,
    reminderChannel: data.reminderChannel,
    updatedAt: data.updatedAt
  })
  return { ...data, _id: id }
}

/** 保存设置（局部更新） */
export async function saveSettings(
  current: AppSettings,
  patch: Partial<Pick<AppSettings, 'defaultAdvanceDays' | 'categories' | 'reminderChannel'>>
): Promise<AppSettings> {
  const merged: AppSettings = {
    ...current,
    ...patch,
    categories: mergeCategories(patch.categories ?? current.categories),
    updatedAt: Date.now()
  }
  if (current._id) {
    await updateDoc(COLLECTIONS.settings, current._id, {
      defaultAdvanceDays: merged.defaultAdvanceDays,
      categories: merged.categories,
      reminderChannel: merged.reminderChannel,
      updatedAt: merged.updatedAt
    })
  }
  return merged
}
