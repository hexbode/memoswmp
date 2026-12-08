/**
 * 图片选择、压缩与上传
 * 流程：chooseMedia -> compressImage（主图 1600px / 缩略图 400px）-> 云存储上传
 * 说明：云存储路径按 openid/itemId 分目录，便于删除物品时统一清理
 */
import type { AttachmentType } from '@/types'

/** 上传后的图片信息 */
export interface UploadedImage {
  fileID: string
  thumbFileID: string
  width: number
  height: number
  size: number
}

/** 从路径中提取扩展名 */
function pickExtension(path: string): string {
  const match = path.match(/\.(png|jpe?g|webp)$/i)
  return match ? match[1].toLowerCase() : 'jpg'
}

/** 调起相册/相机选图，单次最多 9 张 */
export async function chooseImages(count: number): Promise<string[]> {
  const max = Math.min(Math.max(count, 1), 9)
  const result = await wx.chooseMedia({
    count: max,
    mediaType: ['image'],
    sourceType: ['album', 'camera'],
    sizeType: ['compressed']
  })
  return result.tempFiles.map((file) => file.tempFilePath)
}

/** 读取图片宽高 */
function getImageInfo(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    wx.getImageInfo({
      src,
      success: (res) => resolve({ width: res.width, height: res.height }),
      fail: () => resolve({ width: 0, height: 0 })
    })
  })
}

/** 压缩图片；失败时回退原图 */
function compressImage(src: string, width: number, quality = 70): Promise<string> {
  return new Promise((resolve) => {
    wx.compressImage({
      src,
      quality,
      compressedWidth: width,
      success: (res) => resolve(res.tempFilePath),
      fail: () => resolve(src)
    })
  })
}

/** 读取文件大小 */
function getFileSize(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    wx.getFileSystemManager().stat({
      path: filePath,
      success: (res) => resolve(Array.isArray(res.stats) ? 0 : res.stats.size),
      fail: () => resolve(0)
    })
  })
}

/** 上传单个文件到云存储 */
function uploadFile(cloudPath: string, filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    wx.cloud.uploadFile({
      cloudPath,
      filePath,
      success: (res) => resolve(res.fileID),
      fail: (error) => reject(error)
    })
  })
}

/**
 * 压缩并上传一张图片
 * @param params.src 本地临时路径
 * @param params.openid 当前用户 openid
 * @param params.itemId 关联物品 id
 * @param params.type 附件类型
 */
export async function uploadItemImage(params: {
  src: string
  openid: string
  itemId: string
  type?: AttachmentType
}): Promise<UploadedImage & { type: AttachmentType }> {
  const { src, openid, itemId, type = 'photo' } = params
  const extension = pickExtension(src)
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const baseDir = `photos/${openid || 'anonymous'}/${itemId}`

  const [mainPath, thumbPath, info] = await Promise.all([
    compressImage(src, 1600, 70),
    compressImage(src, 400, 60),
    getImageInfo(src)
  ])

  const [fileID, thumbFileID, size] = await Promise.all([
    uploadFile(`${baseDir}/${suffix}.${extension}`, mainPath),
    uploadFile(`${baseDir}/${suffix}_thumb.${extension}`, thumbPath),
    getFileSize(mainPath)
  ])

  return {
    fileID,
    thumbFileID,
    width: info.width,
    height: info.height,
    size,
    type
  }
}
