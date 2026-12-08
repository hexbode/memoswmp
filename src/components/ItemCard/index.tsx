/**
 * 物品卡片：首页、物品列表、搜索结果共用
 */
import { Image, Text, View } from '@tarojs/components'
import type { ItemSummary } from '@/types'
import { useAppStore } from '@/store/useAppStore'
import { useTempUrls } from '@/hooks/useTempUrls'
import { getCategoryMeta } from '@/utils/format'
import { getCategoryCapabilities } from '@/utils/category'
import { formatDaysLeft, formatYear } from '@/utils/date'
import { getWarrantyInfo, warrantyStateLabel } from '@/utils/warranty'
import { highlightText, tokenizeQuery } from '@/utils/search'
import './index.scss'

interface ItemCardProps {
  item: ItemSummary
  /** 搜索关键词，用于名称高亮 */
  keyword?: string
  onClick?: (item: ItemSummary) => void
}

export default function ItemCard({ item, keyword = '', onClick }: ItemCardProps) {
  const categories = useAppStore((state) => state.settings.categories)
  const urls = useTempUrls([item.coverFileID])
  const category = getCategoryMeta(item.category, categories)
  const capabilities = getCategoryCapabilities(item.category)
  const warranty = getWarrantyInfo(item)
  const tokens = tokenizeQuery(keyword)
  const segments = highlightText(item.name, tokens)

  const metaParts = [category.label]
  if (item.brand) metaParts.push(item.brand)
  if (item.model) metaParts.push(item.model)
  if (item.purchaseDate) {
    const yearVerb =
      item.category === 'pet' ? '领养' : item.category === 'plant' ? '入手' : '购买'
    metaParts.push(`${formatYear(item.purchaseDate)} 年${yearVerb}`)
  }

  return (
    <View
      className={`item-card pressable ${item.status === 'archived' ? 'item-card--archived' : ''}`}
      onClick={() => onClick?.(item)}
    >
      <View className='item-card__cover' style={{ backgroundColor: `${category.color}1A` }}>
        {item.coverFileID && urls[item.coverFileID] ? (
          <Image className='item-card__image' src={urls[item.coverFileID]} mode='aspectFill' />
        ) : (
          <Text className='item-card__initial' style={{ color: category.color }}>
            {item.name.slice(0, 1) || '物'}
          </Text>
        )}
      </View>

      <View className='item-card__body'>
        <View className='item-card__title-row'>
          <Text className='item-card__name'>
            {segments.map((segment, index) => (
              <Text key={index} className={segment.hit ? 'item-card__hit' : ''}>
                {segment.text}
              </Text>
            ))}
          </Text>
          {item.status === 'archived' && <Text className='tag item-card__status'>已归档</Text>}
        </View>
        <Text className='item-card__meta ellipsis'>{metaParts.join(' · ')}</Text>
        <View className='item-card__tags'>
          {capabilities.hasWarranty ? (
            <>
              <Text
                className={`tag ${
                  warranty.state === 'active'
                    ? 'tag--primary'
                    : warranty.state === 'expired'
                    ? 'tag--danger'
                    : ''
                }`}
              >
                {warrantyStateLabel(warranty.state)}
              </Text>
              {warranty.state === 'active' && (warranty.daysLeft ?? 0) <= 30 && (
                <Text className='tag tag--warn'>{formatDaysLeft(warranty.daysLeft ?? 0)}</Text>
              )}
            </>
          ) : (
            <Text className='tag tag--primary'>{capabilities.maintainLabel}</Text>
          )}
        </View>
      </View>

      <View className='icon-chevron item-card__arrow' />
    </View>
  )
}
