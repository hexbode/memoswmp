/**
 * 订阅消息授权
 * 一次性订阅：用户每勾选一次「允许」，就获得一次发送机会
 */
import { SUBSCRIBE_TEMPLATE_IDS, hasSubscribeTemplate } from '@/config'
import { addSubscribeQuota } from './reminder'

export interface SubscribeResult {
  /** 是否已配置模板 ID */
  configured: boolean
  /** 本次用户允许的模板数量 */
  accepted: number
  /** 本次请求的模板总数 */
  total: number
}

/** 请求订阅消息授权（必须在用户点击事件中调用） */
export async function requestSubscribeMessage(): Promise<SubscribeResult> {
  const ids = [SUBSCRIBE_TEMPLATE_IDS.warranty, SUBSCRIBE_TEMPLATE_IDS.maintain].filter(Boolean)
  if (!hasSubscribeTemplate() || !ids.length) {
    return { configured: false, accepted: 0, total: 0 }
  }

  try {
    const result = await wx.requestSubscribeMessage({ tmplIds: ids })
    const record = result as unknown as Record<string, string>
    const accepted = ids.filter((id) => record[id] === 'accept').length
    if (accepted > 0) {
      await addSubscribeQuota(accepted)
    }
    return { configured: true, accepted, total: ids.length }
  } catch (error) {
    console.warn('[notify] 订阅授权失败或用户取消', error)
    return { configured: true, accepted: 0, total: ids.length }
  }
}
