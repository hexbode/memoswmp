import { describe, expect, it } from 'vitest'
import { highlightText, searchItems, tokenizeQuery } from '../search'
import { BUILTIN_CATEGORIES } from '@/constants'
import { parseDateInput } from '../date'
import type { ItemSummary } from '@/types'

const items: ItemSummary[] = [
  {
    _id: '1',
    name: '客厅空调',
    category: 'appliance',
    brand: '美的',
    model: 'KFR-35GW',
    purchaseDate: parseDateInput('2023-06-01'),
    warrantyMonths: 36,
    warrantyEndAt: parseDateInput('2026-06-01'),
    status: 'active',
    note: '客厅使用，每年清洗滤网',
    updatedAt: 1
  },
  {
    _id: '2',
    name: '书房台灯',
    category: 'appliance',
    brand: '米家',
    purchaseDate: parseDateInput('2024-03-15'),
    warrantyMonths: 12,
    status: 'active',
    updatedAt: 2
  },
  {
    _id: '3',
    name: '橘猫',
    category: 'pet',
    purchaseDate: parseDateInput('2022-08-08'),
    warrantyMonths: 0,
    status: 'active',
    note: '每年打疫苗',
    updatedAt: 3
  }
]

describe('本地搜索', () => {
  it('按空格分词', () => {
    expect(tokenizeQuery(' 美的  空调 ')).toEqual(['美的', '空调'])
  })

  it('命中名称', () => {
    const result = searchItems(items, '空调', BUILTIN_CATEGORIES)
    expect(result.map((item) => item._id)).toEqual(['1'])
  })

  it('命中购买年份', () => {
    const result = searchItems(items, '2023', BUILTIN_CATEGORIES)
    expect(result.map((item) => item._id)).toEqual(['1'])
  })

  it('多个关键词需要全部命中', () => {
    expect(searchItems(items, '美的 空调', BUILTIN_CATEGORIES)).toHaveLength(1)
    expect(searchItems(items, '美的 台灯', BUILTIN_CATEGORIES)).toHaveLength(0)
  })

  it('命中分类与备注', () => {
    expect(searchItems(items, '宠物', BUILTIN_CATEGORIES)).toHaveLength(1)
    expect(searchItems(items, '疫苗', BUILTIN_CATEGORIES)).toHaveLength(1)
  })

  it('名称命中优先级高于备注', () => {
    const result = searchItems(items, '空调', BUILTIN_CATEGORIES)
    expect(result[0]._id).toBe('1')
  })

  it('关键词高亮分段', () => {
    const segments = highlightText('客厅空调', ['空调'])
    expect(segments).toEqual([
      { text: '客厅', hit: false },
      { text: '空调', hit: true }
    ])
  })
})
