/**
 * 登录云函数：返回调用方 openid
 * 前端只在启动时调用一次，用于后续查询条件与云存储路径
 */
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async () => {
  const { OPENID, APPID, UNIONID } = cloud.getWXContext()
  return {
    openid: OPENID,
    appid: APPID,
    unionid: UNIONID || ''
  }
}
