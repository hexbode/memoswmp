/**
 * 物品列表：分类筛选、在用/已归档切换、名称/品牌/年份搜索
 */
import { useMemo, useState } from 'react'
import Taro, { usePullDownRefresh } from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'
import { useAppStore } from '@/store/useAppStore'
import { searchItems } from '@/utils/search'
import CategoryChips from '@/components/CategoryChips'
import ItemCard from '@/components/ItemCard'
import EmptyState from '@/components/EmptyState'
import type { ItemSummary } from '@/types'
import './index.scss'

type StatusFilter = 'active' | 'archived'

export default function ItemsPage() {
  const items = useAppStore((state) => state.items)
  const categories = useAppStore((state) => state.settings.categories)
  const refresh = useAppStore((state) => state.refresh)

  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState<StatusFilter>('active')

  usePullDownRefresh(async () => {
    try {
      await refresh()
    } finally {
      Taro.stopPullDownRefresh()
    }
  })

  const filtered = useMemo(() => {
    const byStatus = items.filter((item) => item.status === status)
    const byCategory = category
      ? byStatus.filter((item) => item.category === category)
      : byStatus
    return keyword.trim() ? searchItems(byCategory, keyword, categories) : byCategory
  }, [items, status, category, keyword, categories])

  const activeCount = items.filter((item) => item.status === 'active').length
  const archivedCount = items.length - activeCount

  const openItem = (item: ItemSummary) => {
    Taro.navigateTo({ url: `/pages/item-detail/index?id=${item._id}` })
  }

  return (
    <View className='page-shell items-page'>
      <View className='items-header'>
        <View className='items-header__title-row'>
          <View>
            <Text className='items-header__title'>物品档案</Text>
            <Text className='items-header__sub'>
              {activeCount} 件在用{archivedCount ? ` · ${archivedCount} 件已归档` : ''}
            </Text>
          </View>
          <View
            className='items-header__search-entry'
            onClick={() => Taro.navigateTo({ url: '/pages/search/index' })}
          >
            <View className='icon-search' />
          </View>
        </View>

        <View className='search-box'>
          <View className='icon-search search-box__icon' />
          <Input
            className='search-box__input'
            value={keyword}
            placeholder='搜索名称、品牌、型号或年份'
            placeholderClass='form-placeholder'
            confirmType='search'
            onInput={(event) => setKeyword(event.detail.value)}
          />
          {keyword ? (
            <View className='search-box__clear' onClick={() => setKeyword('')}>
              ×
            </View>
          ) : null}
        </View>

        <View className='status-switch'>
          <View
            className={`status-switch__item ${status === 'active' ? 'status-switch__item--active' : ''}`}
            onClick={() => setStatus('active')}
          >
            在用 {activeCount}
          </View>
          <View
            className={`status-switch__item ${
              status === 'archived' ? 'status-switch__item--active' : ''
            }`}
            onClick={() => setStatus('archived')}
          >
            已归档 {archivedCount}
          </View>
        </View>

        <CategoryChips categories={categories} value={category} onChange={setCategory} />
      </View>

      <View className='items-list'>
        {filtered.length > 0 ? (
          filtered.map((item) => (
            <ItemCard key={item._id} item={item} keyword={keyword} onClick={openItem} />
          ))
        ) : (
          <EmptyState
            title={keyword ? '没有找到匹配的物品' : status === 'archived' ? '还没有归档物品' : '还没有物品'}
            description={
              keyword
                ? '换个关键词试试，例如品牌、型号或购买年份。'
                : status === 'archived'
                ? '暂时不想看的物品可以归档，随时能恢复。'
                : '建立第一条档案，保修和保养到期会自动提醒。'
            }
            actionText={keyword || status === 'archived' ? undefined : '添加物品'}
            onAction={
              keyword || status === 'archived'
                ? undefined
                : () => Taro.navigateTo({ url: '/pages/item-edit/index' })
            }
          />
        )}
        {filtered.length > 0 ? <Text className='items-list__end'>共 {filtered.length} 件</Text> : null}
      </View>

      <View
        className='fab'
        onClick={() => Taro.navigateTo({ url: '/pages/item-edit/index' })}
      >
        <View className='icon-plus' />
      </View>
    </View>
  )
}
