/**
 * 云开发基础封装
 * - 统一初始化 wx.cloud
 * - 统一登录获取 openid（localStorage 只做缓存，启动时仍会重新校验）
 * - 统一错误信息格式
 */
import { CLOUD_ENV_ID } from '@/config'
import { CLOUD_FUNCTIONS, STORAGE_KEYS } from '@/constants'
import { getStorage, setStorage } from '@/utils/storage'

let cloudInitialized = false
let memoryOpenid = ''

/** 判断当前运行环境是否支持云开发 */
export function isCloudSupported(): boolean {
  return typeof wx !== 'undefined' && Boolean(wx.cloud)
}

/** 初始化云开发；未填写环境 ID 时使用开发者工具当前默认环境 */
export function initCloud(): void {
  if (cloudInitialized) return
  if (!isCloudSupported()) {
    throw new Error('当前环境不支持云开发，请使用微信小程序真机或开发者工具')
  }
  wx.cloud.init({
    ...(CLOUD_ENV_ID ? { env: CLOUD_ENV_ID } : {}),
    traceUser: true
  })
  cloudInitialized = true
}

/** 获取数据库实例 */
export function getDB() {
  initCloud()
  return wx.cloud.database()
}

/** 调用云函数并返回业务结果 */
export async function callFunction<T>(name: string, data?: Record<string, unknown>): Promise<T> {
  initCloud()
  try {
    const result = await wx.cloud.callFunction({ name, data })
    return result.result as T
  } catch (error) {
    console.error(`[cloud] 云函数 ${name} 调用失败`, error)
    throw new Error(normalizeError(error, `云函数 ${name} 调用失败，请确认已部署并安装依赖`))
  }
}

/** 从云函数获取 openid */
export async function fetchOpenid(): Promise<string> {
  const result = await callFunction<{ openid: string }>(CLOUD_FUNCTIONS.login)
  if (!result?.openid) throw new Error('登录失败：未获取到 openid')
  memoryOpenid = result.openid
  setStorage(STORAGE_KEYS.openid, result.openid)
  return result.openid
}

/** 获取已缓存的 openid（仅用于图片上传路径等非查询场景） */
export function getCachedOpenid(): string {
  if (memoryOpenid) return memoryOpenid
  const cached = getStorage(STORAGE_KEYS.openid, '')
  memoryOpenid = cached || ''
  return memoryOpenid
}

/** 确保拿到 openid：优先内存/缓存，缓存缺失时重新登录 */
export async function ensureOpenid(): Promise<string> {
  const cached = getCachedOpenid()
  if (cached) return cached
  return fetchOpenid()
}

/** 批量换取云存储临时链接 */
export async function getTempFileUrls(fileIDs: string[]): Promise<Record<string, string>> {
  const valid = Array.from(new Set(fileIDs.filter(Boolean)))
  if (!valid.length) return {}
  initCloud()
  try {
    const result = await wx.cloud.getTempFileURL({ fileList: valid })
    const map: Record<string, string> = {}
    result.fileList.forEach((file) => {
      if (file.status === 0 && file.tempFileURL) {
        map[file.fileID] = file.tempFileURL
      }
    })
    return map
  } catch (error) {
    console.warn('[cloud] 获取临时链接失败', error)
    return {}
  }
}

/** 把各种异常转成可展示的中文提示 */
export function normalizeError(error: unknown, fallback = '操作失败，请稍后重试'): string {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const message = (error as { message?: string; errMsg?: string }).message
    const errMsg = (error as { errMsg?: string }).errMsg
    if (message && message !== 'request:fail') return message
    if (errMsg) return errMsg
  }
  return fallback
}
