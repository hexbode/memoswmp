/**
 * 全局状态（Zustand）
 * 职责：
 * - 启动时先读本地缓存，保证弱网/离线也能看到列表
 * - 再静默登录并同步云端数据
 * - 统一维护物品摘要、提醒、设置，页面不再各自请求
 */
import { create } from 'zustand'
import type { AppSettings, ItemSummary, Reminder } from '@/types'
import { STORAGE_KEYS } from '@/constants'
import { fetchOpenid, getCachedOpenid, isCloudSupported, normalizeError } from '@/services/cloud'
import { fetchItems, toItemSummary } from '@/services/item'
import { fetchReminders } from '@/services/reminder'
import { createDefaultSettings, fetchSettings, mergeCategories, saveSettings } from '@/services/settings'
import { getStorage, setStorage } from '@/utils/storage'

interface AppStore {
  /** 当前用户 openid */
  openid: string
  /** 首屏是否可渲染 */
  ready: boolean
  /** 是否正在同步云端 */
  syncing: boolean
  /** 最近一次同步错误（网络/云环境） */
  error: string
  items: ItemSummary[]
  reminders: Reminder[]
  settings: AppSettings
  lastSyncAt: number
  /** 启动：缓存优先，云端随后 */
  bootstrap: () => Promise<void>
  /** 主动刷新（下拉刷新、编辑完成后调用） */
  refresh: () => Promise<void>
  /** 更新设置并持久化 */
  patchSettings: (
    patch: Partial<Pick<AppSettings, 'defaultAdvanceDays' | 'categories' | 'reminderChannel'>>
  ) => Promise<void>
  clearError: () => void
}

/** 把物品摘要写入缓存 */
function cacheItems(items: ItemSummary[]): void {
  setStorage(STORAGE_KEYS.itemSummary, items)
}

/** 把设置写入缓存 */
function cacheSettings(settings: AppSettings): void {
  setStorage(STORAGE_KEYS.settings, settings)
}

/** 把提醒写入缓存，弱网时首页仍可展示到期事项 */
function cacheReminders(reminders: Reminder[]): void {
  setStorage(STORAGE_KEYS.reminders, reminders)
}

/** 读取缓存中的设置，并补齐内置分类 */
function loadCachedSettings(): AppSettings {
  const cached = getStorage<AppSettings | null>(STORAGE_KEYS.settings, null)
  if (!cached) return createDefaultSettings()
  return {
    ...createDefaultSettings(),
    ...cached,
    categories: mergeCategories(cached.categories)
  }
}

export const useAppStore = create<AppStore>((set, get) => ({
  openid: getCachedOpenid(),
  ready: false,
  syncing: false,
  error: '',
  items: [],
  reminders: [],
  settings: createDefaultSettings(),
  lastSyncAt: 0,

  bootstrap: async () => {
    // 1. 先渲染缓存，避免白屏
    const cachedItems = getStorage<ItemSummary[]>(STORAGE_KEYS.itemSummary, [])
    const cachedReminders = getStorage<Reminder[]>(STORAGE_KEYS.reminders, [])
    const cachedSettings = loadCachedSettings()
    set({
      items: cachedItems,
      reminders: cachedReminders,
      settings: cachedSettings,
      ready: true
    })

    if (!isCloudSupported()) {
      // H5 仅用于界面预览，不提示云端错误；小程序环境保留明确提示
      set({
        error:
          process.env.TARO_ENV === 'h5'
            ? ''
            : '当前环境不支持云开发，请使用微信小程序运行'
      })
      return
    }

    // 2. 静默同步云端
    set({ syncing: true })
    try {
      const openid = await fetchOpenid()
      const [settings, items, reminders] = await Promise.all([
        fetchSettings(),
        fetchItems(),
        fetchReminders()
      ])
      const summaries = items.map(toItemSummary)
      const syncedAt = Date.now()
      set({
        openid,
        settings,
        items: summaries,
        reminders,
        error: '',
        lastSyncAt: syncedAt
      })
      cacheItems(summaries)
      cacheReminders(reminders)
      cacheSettings(settings)
      setStorage(STORAGE_KEYS.lastSyncAt, syncedAt)
    } catch (error) {
      set({
        error: normalizeError(
          error,
          '同步失败，请检查云开发环境与数据库集合是否已创建'
        )
      })
    } finally {
      set({ syncing: false, ready: true })
    }
  },

  refresh: async () => {
    if (!isCloudSupported()) return
    set({ syncing: true })
    try {
      const [items, reminders] = await Promise.all([fetchItems(), fetchReminders()])
      const summaries = items.map(toItemSummary)
      const syncedAt = Date.now()
      set({ items: summaries, reminders, error: '', lastSyncAt: syncedAt })
      cacheItems(summaries)
      cacheReminders(reminders)
      setStorage(STORAGE_KEYS.lastSyncAt, syncedAt)
    } catch (error) {
      set({ error: normalizeError(error, '刷新失败，请稍后重试') })
      throw error
    } finally {
      set({ syncing: false })
    }
  },

  patchSettings: async (patch) => {
    const current = get().settings
    const merged = await saveSettings(current, patch)
    set({ settings: merged })
    cacheSettings(merged)
  },

  clearError: () => set({ error: '' })
}))
