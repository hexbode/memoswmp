/**
 * 分类筛选 chips
 */
import { ScrollView, Text, View } from '@tarojs/components'
import type { CategoryOption } from '@/types'
import './index.scss'

interface CategoryChipsProps {
  categories: CategoryOption[]
  value: string
  onChange: (key: string) => void
  /** 是否显示「全部」选项 */
  includeAll?: boolean
}

export default function CategoryChips({
  categories,
  value,
  onChange,
  includeAll = true
}: CategoryChipsProps) {
  return (
    <ScrollView scrollX enhanced showScrollbar={false} className='category-chips'>
      <View className='category-chips__row'>
        {includeAll && (
          <View
            className={`chip chip--small ${value === '' ? 'chip--active' : ''}`}
            onClick={() => onChange('')}
          >
            <Text>全部</Text>
          </View>
        )}
        {categories.map((category) => (
          <View
            key={category.key}
            className={`chip chip--small ${value === category.key ? 'chip--active' : ''}`}
            onClick={() => onChange(category.key)}
          >
            <View className='category-chips__dot' style={{ backgroundColor: category.color }} />
            <Text>{category.label}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  )
}
