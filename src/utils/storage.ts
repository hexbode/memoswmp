/**
 * 本地缓存封装
 * 小程序 storage 读写可能因缓存策略抛错，这里统一兜底，避免阻塞页面渲染
 */
import Taro from '@tarojs/taro'

/** 读取缓存 */
export function getStorage<T>(key: string, fallback: T): T {
  try {
    const value = Taro.getStorageSync(key)
    return (value === '' || value === undefined || value === null ? fallback : value) as T
  } catch {
    return fallback
  }
}

/** 写入缓存 */
export function setStorage<T>(key: string, value: T): void {
  try {
    Taro.setStorageSync(key, value)
  } catch (error) {
    console.warn(`[storage] 写入 ${key} 失败`, error)
  }
}

/** 删除缓存 */
export function removeStorage(key: string): void {
  try {
    Taro.removeStorageSync(key)
  } catch {
    // 忽略删除失败
  }
}
