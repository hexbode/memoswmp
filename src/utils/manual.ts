/**
 * 全网找说明书
 * 微信小程序无法直接跳转外部网页，因此统一生成搜索链接：
 * - H5：直接新窗口打开
 * - 小程序：复制链接，引导用户在浏览器/文件传输助手中打开
 */
import Taro from '@tarojs/taro'
import type { Attachment, Item } from '@/types'
import { getTempFileUrls, normalizeError } from '@/services/cloud'
import {
  getFileExtension,
  isImageFile,
  isOpenableFile,
  manualDisplayName
} from './file'

/** 搜索来源 */
export type ManualSearchSource = 'bing' | 'baidu'

/** 根据品牌、型号、名称生成搜索关键词（限定 PDF 手册） */
export function buildManualSearchQuery(
  item: Pick<Item, 'name' | 'brand' | 'model'>
): string {
  const parts = [item.brand, item.model, item.name]
    .map((part) => (part || '').trim())
    .filter(Boolean)
  return `${Array.from(new Set(parts)).join(' ')} 说明书 使用手册 filetype:pdf`
}

/** 生成搜索链接 */
export function buildManualSearchUrl(source: ManualSearchSource, query: string): string {
  const encoded = encodeURIComponent(query)
  return source === 'baidu'
    ? `https://www.baidu.com/s?wd=${encoded}`
    : `https://cn.bing.com/search?q=${encoded}`
}

/** 提取链接域名，用于展示 */
export function getLinkHost(url: string): string {
  const match = /^https?:\/\/([^/?#]+)/i.exec(url)
  return match ? match[1] : '在线链接'
}

/**
 * 打开外部链接
 * H5 直接新窗口打开；微信小程序复制链接并提示用户到浏览器打开
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (process.env.TARO_ENV === 'h5' && typeof window !== 'undefined') {
    const opened = window.open(url, '_blank')
    if (!opened) window.location.href = url
    return
  }

  try {
    await Taro.setClipboardData({ data: url })
    await Taro.showModal({
      title: '链接已复制',
      content:
        '微信小程序不能直接打开外部网页。请把链接发送给「文件传输助手」后点击打开，或粘贴到手机浏览器中查看。',
      showCancel: false,
      confirmText: '知道了'
    })
  } catch (error) {
    Taro.showToast({ title: normalizeError(error, '复制失败'), icon: 'none' })
  }
}

/** 打开说明书：在线链接、图片、文档分别处理 */
export async function openManualAttachment(attachment: Attachment): Promise<void> {
  if (attachment.url) {
    await openExternalUrl(attachment.url)
    return
  }

  const displayName = manualDisplayName(attachment)
  const extension = getFileExtension(displayName)

  try {
    if (isImageFile(displayName)) {
      const map = await getTempFileUrls([attachment.fileID])
      const url = map[attachment.fileID]
      if (url) {
        Taro.previewImage({ current: url, urls: [url] })
      }
      return
    }

    if (!isOpenableFile(displayName)) {
      Taro.showToast({ title: '该文件类型暂不支持预览', icon: 'none' })
      return
    }

    Taro.showLoading({ title: '打开中' })
    const download = await new Promise<{ tempFilePath: string }>((resolve, reject) => {
      wx.cloud.downloadFile({
        fileID: attachment.fileID,
        success: (res) => resolve({ tempFilePath: res.tempFilePath }),
        fail: (error) => reject(error)
      })
    })
    const fileType = extension as 'pdf' | 'doc' | 'docx' | 'xls' | 'xlsx' | 'ppt' | 'pptx'
    await new Promise<void>((resolve, reject) => {
      wx.openDocument({
        filePath: download.tempFilePath,
        fileType,
        showMenu: true,
        success: () => resolve(),
        fail: (error) => reject(error)
      })
    })
  } catch (error) {
    Taro.showToast({ title: normalizeError(error, '打开失败'), icon: 'none' })
  } finally {
    Taro.hideLoading()
  }
}
