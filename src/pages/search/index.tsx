/**
 * 搜索页：本地摘要搜索 + 关键词高亮
 */
import { useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'
import { useAppStore } from '@/store/useAppStore'
import { searchItems } from '@/utils/search'
import CategoryChips from '@/components/CategoryChips'
import ItemCard from '@/components/ItemCard'
import EmptyState from '@/components/EmptyState'
import type { ItemSummary } from '@/types'
import './index.scss'

export default function SearchPage() {
  const items = useAppStore((state) => state.items)
  const categories = useAppStore((state) => state.settings.categories)
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('')

  const scopedItems = useMemo(
    () => (category ? items.filter((item) => item.category === category) : items),
    [items, category]
  )

  const results = useMemo(() => {
    if (!keyword.trim()) return []
    return searchItems(scopedItems, keyword, categories)
  }, [scopedItems, keyword, categories])

  // 未输入时给出几个可点击的示例关键词
  const suggestions = useMemo(() => {
    const names = items.slice(0, 3).map((item) => item.name)
    const brands = items
      .map((item) => item.brand)
      .filter((brand): brand is string => Boolean(brand))
      .slice(0, 2)
    return Array.from(new Set([...names, ...brands])).slice(0, 5)
  }, [items])

  const openItem = (item: ItemSummary) => {
    Taro.navigateTo({ url: `/pages/item-detail/index?id=${item._id}` })
  }

  return (
    <View className='page-shell search-page'>
      <View className='search-page__header'>
        <View className='search-box search-box--focus'>
          <View className='icon-search search-box__icon' />
          <Input
            className='search-box__input'
            value={keyword}
            focus
            placeholder='物品名称、品牌、型号、年份'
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
        <CategoryChips categories={categories} value={category} onChange={setCategory} />
      </View>

      <View className='search-page__body'>
        {!keyword.trim() ? (
          <View className='search-hints'>
            <Text className='search-hints__title'>可以这样搜</Text>
            <View className='search-hints__row'>
              {['空调', '2023', '发票'].map((word) => (
                <View key={word} className='chip chip--small' onClick={() => setKeyword(word)}>
                  {word}
                </View>
              ))}
            </View>
            {suggestions.length ? (
              <>
                <Text className='search-hints__title search-hints__title--second'>你的物品</Text>
                <View className='search-hints__row'>
                  {suggestions.map((word) => (
                    <View
                      key={word}
                      className='chip chip--small'
                      onClick={() => setKeyword(word)}
                    >
                      {word}
                    </View>
                  ))}
                </View>
              </>
            ) : null}
            <Text className='search-hints__desc'>
              搜索完全在本地完成，断网时也能查到已缓存的物品摘要。
            </Text>
          </View>
        ) : results.length ? (
          <>
            <View className='search-page__count'>
              <Text className='muted'>找到 {results.length} 件物品</Text>
              <Text className='faint'>按相关度排序</Text>
            </View>
            {results.map((item) => (
              <ItemCard key={item._id} item={item} keyword={keyword} onClick={openItem} />
            ))}
          </>
        ) : (
          <EmptyState
            title='没有找到匹配的物品'
            description={`没有名称、品牌或年份包含「${keyword}」的物品，换个词试试。`}
          />
        )}
      </View>
    </View>
  )
}
