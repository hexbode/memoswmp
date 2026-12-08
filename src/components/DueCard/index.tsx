/**
 * 到期提醒卡片：首页「近期提醒」与提醒中心共用
 */
import { Text, View } from '@tarojs/components'
import type { DueEntry } from '@/types'
import { formatDate, formatDaysLeft, shanghai } from '@/utils/date'
import './index.scss'

interface DueCardProps {
  entry: DueEntry
  /** 点击整张卡片 */
  onOpen?: (entry: DueEntry) => void
  /** 点击「完成」按钮（仅保养提醒） */
  onComplete?: (entry: DueEntry) => void
  /** 是否展示左侧日期块 */
  showDateBlock?: boolean
}

export default function DueCard({ entry, onOpen, onComplete, showDateBlock = true }: DueCardProps) {
  const dayjsObject = shanghai(entry.dueAt)
  const month = dayjsObject.month() + 1
  const day = dayjsObject.date()
  const stateClass =
    entry.state === 'overdue'
      ? 'due-card--overdue'
      : entry.state === 'due'
      ? 'due-card--due'
      : 'due-card--upcoming'

  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation()
  const kindLabel =
    entry.kind === 'warranty' ? '保修' : entry.kind === 'followup' ? '复诊' : '保养'
  const kindTagClass =
    entry.kind === 'warranty'
      ? 'tag--blue'
      : entry.kind === 'followup'
      ? 'tag--warn'
      : 'tag--primary'

  return (
    <View className={`due-card pressable ${stateClass}`} onClick={() => onOpen?.(entry)}>
      {showDateBlock && (
        <View className='due-card__date'>
          <Text className='due-card__month'>{month} 月</Text>
          <Text className='due-card__day'>{day}</Text>
        </View>
      )}

      <View className='due-card__body'>
        <View className='due-card__title-row'>
          <Text className='due-card__name ellipsis'>{entry.itemName}</Text>
          <Text className={`tag ${kindTagClass}`}>{kindLabel}</Text>
        </View>
        <Text className='due-card__title ellipsis'>{entry.title}</Text>
        <Text className='due-card__meta'>
          {formatDate(entry.dueAt)} · {formatDaysLeft(entry.daysLeft)}
        </Text>
      </View>

      {(entry.kind === 'maintain' || entry.kind === 'followup') && onComplete ? (
        <View
          className='due-card__done'
          onClick={(event) => {
            stop(event)
            onComplete(entry)
          }}
        >
          完成
        </View>
      ) : (
        <View className='icon-chevron due-card__arrow' />
      )}
    </View>
  )
}
