/**
 * 说明书等文件的选择、上传与类型判断
 * 微信小程序无法直接选择本地文件，只能从聊天记录（含文件传输助手）中选择
 */
import type { Attachment } from '@/types'

/** 允许选择的说明书文件类型 */
export const MANUAL_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'jpg',
  'jpeg',
  'png'
]

/** 可通过 wx.openDocument 打开的文件类型 */
const OPENABLE_TYPES = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx']

/** 聊天文件选择结果 */
export interface PickedManualFile {
  path: string
  name: string
  size: number
  extension: string
}

/** 取文件扩展名（小写，不含点） */
export function getFileExtension(nameOrPath: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(nameOrPath)
  return match ? match[1].toLowerCase() : ''
}

/** 判断文件是否为图片 */
export function isImageFile(nameOrPath: string): boolean {
  return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(getFileExtension(nameOrPath))
}

/** 判断文件能否直接在小程序内打开 */
export function isOpenableFile(nameOrPath: string): boolean {
  return OPENABLE_TYPES.includes(getFileExtension(nameOrPath))
}

/** 从聊天记录中选择说明书文件 */
export async function chooseManualFiles(count = 5): Promise<PickedManualFile[]> {
  const max = Math.min(Math.max(count, 1), 9)
  const result = await wx.chooseMessageFile({
    count: max,
    type: 'file',
    extension: MANUAL_EXTENSIONS
  })
  return result.tempFiles.map((file) => ({
    path: file.path,
    name: file.name,
    size: file.size,
    extension: getFileExtension(file.name) || getFileExtension(file.path)
  }))
}

/** 上传说明书文件到云存储，返回 fileID */
export function uploadManualFile(params: {
  filePath: string
  fileName: string
  openid: string
  itemId: string
}): Promise<string> {
  const { filePath, fileName, openid, itemId } = params
  const extension = getFileExtension(fileName) || 'bin'
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const cloudPath = `manuals/${openid || 'anonymous'}/${itemId}/${suffix}.${extension}`

  return new Promise((resolve, reject) => {
    wx.cloud.uploadFile({
      cloudPath,
      filePath,
      success: (res) => resolve(res.fileID),
      fail: (error) => reject(error)
    })
  })
}

/** 说明书附件的展示名 */
export function manualDisplayName(attachment: Attachment): string {
  if (attachment.name) return attachment.name
  if (attachment.url) {
    const match = /^https?:\/\/([^/?#]+)/i.exec(attachment.url)
    return match ? match[1] : '在线说明书'
  }
  return `说明书.${getFileExtension(attachment.fileID) || 'file'}`
}
