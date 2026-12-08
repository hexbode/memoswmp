/**
 * 物品档案数据访问
 * 所有查询都带 _openid，遵守「仅创建者可读写」的安全规则
 */
import type { Item, ItemSummary } from '@/types'
import { CLOUD_FUNCTIONS, COLLECTIONS } from '@/constants'
import { calcWarrantyEndAt } from '@/utils/warranty'
import { callFunction, ensureOpenid } from './cloud'
import { addDoc, fetchAll, getDoc, updateDoc } from './db'

/** 表单提交的数据结构 */
export interface ItemDraft {
  name: string
  category: string
  brand?: string
  model?: string
  purchaseDate?: number
  purchasePrice?: number
  warrantyMonths: number
  note?: string
}

/** 把完整物品转成搜索/列表摘要 */
export function toItemSummary(item: Item): ItemSummary {
  return {
    _id: item._id as string,
    name: item.name,
    category: item.category,
    brand: item.brand,
    model: item.model,
    purchaseDate: item.purchaseDate,
    warrantyEndAt: item.warrantyEndAt,
    warrantyMonths: item.warrantyMonths,
    coverFileID: item.coverFileID,
    status: item.status,
    note: item.note,
    updatedAt: item.updatedAt ?? item.createdAt ?? Date.now()
  }
}

/** 拉取当前用户全部物品，按最近更新排序 */
export async function fetchItems(): Promise<Item[]> {
  const openid = await ensureOpenid()
  const items = await fetchAll<Item>(COLLECTIONS.items, { _openid: openid })
  return items.sort((a, b) => {
    return (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0)
  })
}

/** 读取单个物品 */
export async function fetchItem(itemId: string): Promise<Item> {
  return getDoc<Item>(COLLECTIONS.items, itemId)
}

/** 新增物品：自动计算保修截止日 */
export async function createItem(draft: ItemDraft): Promise<Item> {
  const timestamp = Date.now()
  const data: Item = {
    name: draft.name.trim(),
    category: draft.category,
    brand: draft.brand?.trim() || undefined,
    model: draft.model?.trim() || undefined,
    purchaseDate: draft.purchaseDate,
    purchasePrice: draft.purchasePrice,
    warrantyMonths: draft.warrantyMonths,
    warrantyEndAt: calcWarrantyEndAt(draft.purchaseDate, draft.warrantyMonths),
    status: 'active',
    note: draft.note?.trim() || undefined,
    createdAt: timestamp,
    updatedAt: timestamp
  }
  const id = await addDoc(COLLECTIONS.items, data as unknown as Record<string, unknown>)
  return { ...data, _id: id }
}

/** 更新物品：同步重算保修截止日 */
export async function updateItem(itemId: string, draft: ItemDraft): Promise<void> {
  await updateDoc(COLLECTIONS.items, itemId, {
    name: draft.name.trim(),
    category: draft.category,
    brand: draft.brand?.trim() || undefined,
    model: draft.model?.trim() || undefined,
    purchaseDate: draft.purchaseDate,
    purchasePrice: draft.purchasePrice,
    warrantyMonths: draft.warrantyMonths,
    warrantyEndAt: calcWarrantyEndAt(draft.purchaseDate, draft.warrantyMonths),
    // 保修信息变更后允许下一轮定时任务重新提醒
    warrantyNotifiedOn: undefined,
    note: draft.note?.trim() || undefined,
    updatedAt: Date.now()
  })
}

/** 归档 / 恢复物品 */
export async function setItemArchived(itemId: string, archived: boolean): Promise<void> {
  await updateDoc(COLLECTIONS.items, itemId, {
    status: archived ? 'archived' : 'active',
    updatedAt: Date.now()
  })
}

/** 更新封面图；不传 fileID 时清除封面 */
export async function setItemCover(itemId: string, fileID?: string): Promise<void> {
  await updateDoc(COLLECTIONS.items, itemId, {
    coverFileID: fileID,
    updatedAt: Date.now()
  })
}

/** 记录最近一次保养时间 */
export async function touchItemMaintained(itemId: string, maintainedAt: number): Promise<void> {
  await updateDoc(COLLECTIONS.items, itemId, {
    lastMaintainedAt: maintainedAt,
    updatedAt: Date.now()
  })
}

/** 删除物品：云函数统一清理附件文件、记录、提醒与档案本身 */
export async function deleteItem(itemId: string): Promise<void> {
  await callFunction(CLOUD_FUNCTIONS.deleteItem, { itemId })
}
