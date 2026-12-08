/**
 * 空状态：列表无数据、搜索无结果时使用
 */
import { Text, View } from '@tarojs/components'
import './index.scss'

interface EmptyStateProps {
  title: string
  description?: string
  actionText?: string
  onAction?: () => void
}

export default function EmptyState({ title, description, actionText, onAction }: EmptyStateProps) {
  return (
    <View className='empty-state'>
      <View className='empty-state__art'>
        <View className='empty-state__ring' />
        <View className='empty-state__sheet empty-state__sheet--back' />
        <View className='empty-state__sheet empty-state__sheet--front'>
          <View className='empty-state__line' />
          <View className='empty-state__line empty-state__line--short' />
        </View>
        <View className='empty-state__dot' />
      </View>
      <Text className='empty-state__title'>{title}</Text>
      {description ? <Text className='empty-state__desc'>{description}</Text> : null}
      {actionText && onAction ? (
        <View className='mini-btn mini-btn--solid empty-state__action' onClick={onAction}>
          {actionText}
        </View>
      ) : null}
    </View>
  )
}
