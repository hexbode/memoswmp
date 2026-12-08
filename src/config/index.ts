/**
 * 应用级配置
 * 上线前必须完成的两件事：
 * 1. 将 CLOUD_ENV_ID 替换为微信云开发环境 ID（形如 life-keeper-1gxxxxxx）
 * 2. 在小程序后台申请订阅消息模板，填入 SUBSCRIBE_TEMPLATE_IDS
 */

/** 云开发环境 ID，留空时使用开发者工具当前默认环境 */
export const CLOUD_ENV_ID = ''

/** 订阅消息模板 ID（一次性订阅） */
export const SUBSCRIBE_TEMPLATE_IDS = {
  /** 保修到期提醒模板 */
  warranty: '',
  /** 保养到期提醒模板 */
  maintain: ''
}

/** 应用版本号 */
export const APP_VERSION = '1.0.0'

/** 是否已填写云环境 ID */
export function isCloudEnvConfigured(): boolean {
  return Boolean(CLOUD_ENV_ID.trim())
}

/** 是否有可用的订阅消息模板 */
export function hasSubscribeTemplate(): boolean {
  return Boolean(SUBSCRIBE_TEMPLATE_IDS.warranty || SUBSCRIBE_TEMPLATE_IDS.maintain)
}
