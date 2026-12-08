/**
 * 云数据库通用查询
 * - 小程序端单次 get 上限 20 条，这里自动分页拉全量
 * - 查询条件必须带 _openid（安全规则「仅创建者可读写」）
 * - 排序统一在内存中完成，避免额外复合索引
 */
import { PAGE_SIZE } from '@/constants'
import { getDB } from './cloud'

/** 分页拉取集合全量数据 */
export async function fetchAll<T>(
  collectionName: string,
  where: Record<string, unknown> = {}
): Promise<T[]> {
  const db = getDB()
  const result: T[] = []
  let skip = 0

  // 循环直到返回条数不足一页；设置上限避免异常情况下死循环
  while (skip < 2000) {
    const response = await db
      .collection(collectionName)
      .where(where)
      .skip(skip)
      .limit(PAGE_SIZE)
      .get()
    const list = (response.data || []) as T[]
    result.push(...list)
    if (list.length < PAGE_SIZE) break
    skip += PAGE_SIZE
  }

  return result
}

/** 读取单条文档 */
export async function getDoc<T>(collectionName: string, id: string): Promise<T> {
  const db = getDB()
  const response = await db.collection(collectionName).doc(id).get()
  return response.data as T
}

/** 新增文档，返回 _id */
export async function addDoc(
  collectionName: string,
  data: Record<string, unknown>
): Promise<string> {
  const db = getDB()
  const response = await db.collection(collectionName).add({ data })
  return String(response._id)
}

/**
 * 更新文档
 * 显式传入 undefined 的字段会被真正删除，便于表单清空品牌、日期等可选字段
 */
export async function updateDoc(
  collectionName: string,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  const db = getDB()
  const payload: Record<string, unknown> = {}
  Object.keys(data).forEach((key) => {
    payload[key] = data[key] === undefined ? db.command.remove() : data[key]
  })
  await db.collection(collectionName).doc(id).update({ data: payload })
}

/** 删除文档 */
export async function removeDoc(collectionName: string, id: string): Promise<void> {
  const db = getDB()
  await db.collection(collectionName).doc(id).remove()
}
