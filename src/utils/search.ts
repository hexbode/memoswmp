/**
 * 本地搜索
 * 启动时把物品摘要缓存到本地，搜索完全在本地完成：
 * - 按空格分词，所有关键词都必须命中
 * - 命中范围：名称、品牌、型号、分类、备注、购买年份、购买日期
 * - 排序：名称精确命中 > 名称前缀 > 名称包含 > 品牌/型号 > 年份/备注
 */
import type { CategoryOption, ItemSummary } from '@/types'
import { formatDate, formatYear } from './date'
import { getCategoryMeta } from './format'

/** 分词并统一小写 */
export function tokenizeQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
}

/** 单个关键词对单个物品的命中分数，0 表示未命中 */
function scoreToken(item: ItemSummary, token: string, categories: CategoryOption[]): number {
  const name = item.name.toLowerCase()
  const brand = (item.brand || '').toLowerCase()
  const model = (item.model || '').toLowerCase()
  const note = (item.note || '').toLowerCase()
  const categoryLabel = getCategoryMeta(item.category, categories).label.toLowerCase()
  const year = item.purchaseDate ? formatYear(item.purchaseDate) : ''
  const dateText = item.purchaseDate ? formatDate(item.purchaseDate) : ''

  if (name === token) return 100
  if (name.startsWith(token)) return 80
  if (name.includes(token)) return 60
  if (brand.includes(token)) return 45
  if (model.includes(token)) return 40
  if (year && year === token) return 35
  if (note.includes(token)) return 30
  if (categoryLabel.includes(token)) return 25
  if (dateText.includes(token)) return 20
  return 0
}

/** 计算物品对整串关键词的匹配分数 */
export function scoreItem(
  item: ItemSummary,
  tokens: string[],
  categories: CategoryOption[]
): number {
  if (!tokens.length) return 0
  let total = 0
  for (const token of tokens) {
    const score = scoreToken(item, token, categories)
    if (score === 0) return 0
    total += score
  }
  return total
}

/** 搜索物品，返回按相关度排序的结果 */
export function searchItems(
  items: ItemSummary[],
  query: string,
  categories: CategoryOption[]
): ItemSummary[] {
  const tokens = tokenizeQuery(query)
  if (!tokens.length) return items
  return items
    .map((item) => ({ item, score: scoreItem(item, tokens, categories) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt)
    .map((entry) => entry.item)
}

/** 高亮片段 */
export interface HighlightSegment {
  text: string
  hit: boolean
}

/**
 * 将文本按关键词切分成高亮片段
 * 关键词按长度倒序匹配，避免「空调」被「空」抢先
 */
export function highlightText(text: string, tokens: string[]): HighlightSegment[] {
  if (!text) return []
  if (!tokens.length) return [{ text, hit: false }]

  const lowered = text.toLowerCase()
  // 长关键词优先，避免「空」抢先匹配「空调」
  const sortedTokens = Array.from(new Set(tokens.filter(Boolean))).sort(
    (a, b) => b.length - a.length
  )
  const segments: HighlightSegment[] = []
  let cursor = 0

  while (cursor < text.length) {
    let nearestIndex = -1
    let nearestToken = ''
    sortedTokens.forEach((token) => {
      const index = lowered.indexOf(token, cursor)
      if (index !== -1 && (nearestIndex === -1 || index < nearestIndex)) {
        nearestIndex = index
        nearestToken = token
      }
    })

    if (nearestIndex === -1) {
      segments.push({ text: text.slice(cursor), hit: false })
      break
    }
    if (nearestIndex > cursor) {
      segments.push({ text: text.slice(cursor, nearestIndex), hit: false })
    }
    segments.push({
      text: text.slice(nearestIndex, nearestIndex + nearestToken.length),
      hit: true
    })
    cursor = nearestIndex + nearestToken.length
  }

  return segments.filter((segment) => segment.text.length > 0)
}
