/**
 * 备份导出与导入
 * - 导出：exportData 云函数汇总数据 -> 云存储 JSON -> 下载 -> 微信转发
 * - 导入：选择聊天文件 -> 校验 -> 预演 -> 确认后按 _id 幂等写入
 */
import type {
  AppSettings,
  BackupPayload,
  BackupValidationResult,
  ImportPlan,
  Item,
  MaintenanceRecord,
  Attachment,
  Reminder
} from '@/types'
import { CLOUD_FUNCTIONS, COLLECTIONS } from '@/constants'
import { planImport, validateBackup, ExistingIdSets } from '@/utils/backup'
import { callFunction, ensureOpenid } from './cloud'
import { addDoc, fetchAll, updateDoc } from './db'

/** 导出结果 */
export interface ExportResult {
  fileID: string
  fileName: string
  counts: {
    items: number
    records: number
    attachments: number
    reminders: number
  }
  /** 是否成功唤起微信转发界面 */
  shared: boolean
}

/** 调用云函数导出 JSON，并尝试直接转发到聊天 */
export async function exportBackup(): Promise<ExportResult> {
  const result = await callFunction<Omit<ExportResult, 'shared'>>(CLOUD_FUNCTIONS.exportData)

  const download = await new Promise<{ tempFilePath: string }>((resolve, reject) => {
    wx.cloud.downloadFile({
      fileID: result.fileID,
      success: (res) => resolve({ tempFilePath: res.tempFilePath }),
      fail: (error) => reject(error)
    })
  })

  let shared = false
  try {
    await new Promise<void>((resolve, reject) => {
      wx.shareFileMessage({
        filePath: download.tempFilePath,
        fileName: result.fileName,
        success: () => resolve(),
        fail: (error) => reject(error)
      })
    })
    shared = true
  } catch (error) {
    console.warn('[backup] 转发文件失败，用户可稍后重试', error)
  }

  return { ...result, shared }
}

/**
 * 选择并读取聊天中的 JSON 备份文件
 * 注意：只支持从微信聊天（含文件传输助手）选择文件
 */
export async function chooseBackupFile(): Promise<BackupValidationResult> {
  const file = await new Promise<{ path: string; name: string }>((resolve, reject) => {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['json'],
      success: (res) => {
        const target = res.tempFiles[0]
        if (!target) {
          reject(new Error('未选择文件'))
          return
        }
        resolve({ path: target.path, name: target.name })
      },
      fail: (error) => reject(error)
    })
  })

  const content = await new Promise<string>((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath: file.path,
      encoding: 'utf8',
      success: (res) => resolve(String(res.data)),
      fail: (error) => reject(error)
    })
  })

  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    return {
      ok: false,
      message: '文件不是合法的 JSON，请选择「生活管家」导出的备份文件',
      counts: { items: 0, attachments: 0, records: 0, reminders: 0 }
    }
  }
  return validateBackup(parsed)
}

/** 读取现有数据 id，生成导入预演 */
export async function prepareImport(payload: BackupPayload): Promise<ImportPlan> {
  const openid = await ensureOpenid()
  const [items, attachments, records, reminders, settings] = await Promise.all([
    fetchAll<Item>(COLLECTIONS.items, { _openid: openid }),
    fetchAll<Attachment>(COLLECTIONS.attachments, { _openid: openid }),
    fetchAll<MaintenanceRecord>(COLLECTIONS.records, { _openid: openid }),
    fetchAll<Reminder>(COLLECTIONS.reminders, { _openid: openid }),
    fetchAll<AppSettings>(COLLECTIONS.settings, { _openid: openid })
  ])

  const existing: ExistingIdSets = {
    items: new Set(items.map((item) => item._id as string)),
    attachments: new Set(attachments.map((item) => item._id as string)),
    records: new Set(records.map((item) => item._id as string)),
    reminders: new Set(reminders.map((item) => item._id as string)),
    hasSettings: settings.length > 0
  }
  return planImport(payload, existing)
}

/** 单条写入结果 */
export interface ImportResult {
  success: number
  failed: number
}

/** 幂等写入单个集合：有 _id 且已存在则更新，否则新增 */
async function saveDoc(
  collection: string,
  doc: { _id?: string } & Record<string, unknown>
): Promise<void> {
  const { _id, ...rest } = doc
  if (_id) {
    try {
      await updateDoc(collection, _id, rest)
      return
    } catch {
      // 文档不存在时 update 会失败，改走自定义 _id 新增
    }
    await addDoc(collection, { _id, ...rest })
    return
  }
  await addDoc(collection, rest)
}

/** 执行导入 */
export async function executeImport(payload: BackupPayload): Promise<ImportResult> {
  const openid = await ensureOpenid()
  const result: ImportResult = { success: 0, failed: 0 }

  const write = async (
    collection: string,
    docs: Array<{ _id?: string } & Record<string, unknown>>
  ) => {
    for (const doc of docs) {
      try {
        await saveDoc(collection, doc)
        result.success += 1
      } catch (error) {
        console.warn(`[backup] 导入 ${collection} 失败`, error)
        result.failed += 1
      }
    }
  }

  await write(COLLECTIONS.items, payload.items as unknown as Array<
    { _id?: string } & Record<string, unknown>
  >)
  await write(COLLECTIONS.reminders, payload.reminders as unknown as Array<
    { _id?: string } & Record<string, unknown>
  >)
  await write(COLLECTIONS.records, payload.records as unknown as Array<
    { _id?: string } & Record<string, unknown>
  >)
  await write(COLLECTIONS.attachments, payload.attachments as unknown as Array<
    { _id?: string } & Record<string, unknown>
  >)

  if (payload.settings) {
    try {
      const settings = await fetchAll<AppSettings>(COLLECTIONS.settings, { _openid: openid })
      const document = {
        defaultAdvanceDays: payload.settings.defaultAdvanceDays,
        categories: payload.settings.categories,
        reminderChannel: payload.settings.reminderChannel,
        updatedAt: Date.now()
      }
      if (settings[0]?._id) {
        await updateDoc(COLLECTIONS.settings, settings[0]._id, document)
      } else {
        await addDoc(COLLECTIONS.settings, document)
      }
      result.success += 1
    } catch (error) {
      console.warn('[backup] 导入设置失败', error)
      result.failed += 1
    }
  }

  return result
}
