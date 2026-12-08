/**
 * 提醒中心
 * - 即将到期 / 已过期 / 已完成三个视图
 * - 支持一键完成保养、写入手机日历
 */
import { useMemo, useState } from 'react'
import Taro, { useDidShow, usePullDownRefresh } from '@tarojs/taro'
import { Text, View } from '@tarojs/components'
import { useAppStore } from '@/store/useAppStore'
import { useDueEntries } from '@/hooks/useDueEntries'
import { completeFollowupReminder, completeReminder, getSubscribeQuota } from '@/services/reminder'
import { requestSubscribeMessage } from '@/services/notify'
import { normalizeError } from '@/services/cloud'
import { addEntriesToCalendar } from '@/utils/calendar'
import { formatDate } from '@/utils/date'
import DueCard from '@/components/DueCard'
import EmptyState from '@/components/EmptyState'
import type { DueEntry } from '@/types'
import './index.scss'

type ReminderTab = 'due' | 'overdue' | 'done'

export default function RemindersPage() {
  const reminders = useAppStore((state) => state.reminders)
  const refresh = useAppStore((state) => state.refresh)
  const { due, overdue, upcoming } = useDueEntries()
  const [tab, setTab] = useState<ReminderTab>('due')
  const [quota, setQuota] = useState<number | null>(null)

  useDidShow(() => {
    void refresh().catch(() => undefined)
    getSubscribeQuota()
      .then(setQuota)
      .catch(() => setQuota(null))
  })

  usePullDownRefresh(async () => {
    try {
      await refresh()
    } finally {
      Taro.stopPullDownRefresh()
    }
  })

  const dueList = useMemo(() => [...due, ...upcoming], [due, upcoming])
  const doneList = useMemo(
    () =>
      reminders
        .filter(
          (reminder) => Boolean(reminder.lastDoneAt) || reminder.notifyState === 'done'
        )
        .sort(
          (a, b) =>
            (b.lastDoneAt ?? b.updatedAt ?? 0) - (a.lastDoneAt ?? a.updatedAt ?? 0)
        )
        .slice(0, 20),
    [reminders]
  )

  const openItem = (entry: DueEntry) => {
    Taro.navigateTo({ url: `/pages/item-detail/index?id=${entry.itemId}` })
  }

  const handleComplete = async (entry: DueEntry) => {
    if (!entry.reminderId) return
    const reminder = reminders.find((item) => item._id === entry.reminderId)
    if (!reminder) return
    void requestSubscribeMessage()
    Taro.showLoading({ title: '记录中' })
    try {
      if (reminder.kind === 'followup') {
        await completeFollowupReminder(reminder)
      } else {
        await completeReminder(reminder)
      }
      await refresh()
      Taro.showToast({
        title: reminder.kind === 'followup' ? '复诊已完成' : '已记录完成',
        icon: 'success'
      })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    } finally {
      Taro.hideLoading()
    }
  }

  const handleCalendar = async () => {
    const list = [...overdue, ...due, ...upcoming]
    if (!list.length) {
      Taro.showToast({ title: '暂无可写入的到期日', icon: 'none' })
      return
    }
    Taro.showLoading({ title: '写入日历' })
    try {
      const success = await addEntriesToCalendar(list)
      Taro.hideLoading()
      await Taro.showModal({
        title: '写入完成',
        content: `已向手机日历写入 ${success} 个到期事件。`,
        showCancel: false
      })
    } catch (error) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    }
  }

  return (
    <View className='page-shell reminder-page'>
      <View className='reminder-summary'>
        <View className='reminder-summary__item'>
          <Text className='reminder-summary__num'>{overdue.length}</Text>
          <Text className='reminder-summary__label'>已过期</Text>
        </View>
        <View className='reminder-summary__item'>
          <Text className='reminder-summary__num'>{due.length}</Text>
          <Text className='reminder-summary__label'>即将到期</Text>
        </View>
        <View className='reminder-summary__item'>
          <Text className='reminder-summary__num'>{upcoming.length}</Text>
          <Text className='reminder-summary__label'>未来计划</Text>
        </View>
        <View className='reminder-summary__calendar' onClick={handleCalendar}>
          <View className='reminder-summary__calendar-icon' />
          <Text>日历</Text>
        </View>
      </View>

      {quota !== null ? (
        <View className='quota-strip'>
          <View className={`quota-strip__dot ${quota > 0 ? 'quota-strip__dot--active' : ''}`} />
          <Text>
            {quota > 0
              ? `订阅消息剩余 ${quota} 次授权，到期时会尝试推送`
              : '暂无订阅消息额度，仍可在应用内看到提醒'}
          </Text>
        </View>
      ) : null}

      <View className='tab-switch'>
        <View
          className={`tab-switch__item ${tab === 'due' ? 'tab-switch__item--active' : ''}`}
          onClick={() => setTab('due')}
        >
          即将到期
        </View>
        <View
          className={`tab-switch__item ${tab === 'overdue' ? 'tab-switch__item--active' : ''}`}
          onClick={() => setTab('overdue')}
        >
          已过期
        </View>
        <View
          className={`tab-switch__item ${tab === 'done' ? 'tab-switch__item--active' : ''}`}
          onClick={() => setTab('done')}
        >
          已完成
        </View>
      </View>

      <View className='reminder-list'>
        {tab === 'due' &&
          (dueList.length ? (
            dueList.map((entry) => (
              <DueCard
                key={entry.key}
                entry={entry}
                onOpen={() => openItem(entry)}
                onComplete={handleComplete}
              />
            ))
          ) : (
            <EmptyState title='近期没有到期事项' description='保修和保养都会在这里提前出现。' />
          ))}

        {tab === 'overdue' &&
          (overdue.length ? (
            overdue.map((entry) => (
              <DueCard
                key={entry.key}
                entry={entry}
                onOpen={() => openItem(entry)}
                onComplete={handleComplete}
              />
            ))
          ) : (
            <EmptyState title='没有过期事项' description='保持得很好，继续照看家里的东西。' />
          ))}

        {tab === 'done' &&
          (doneList.length ? (
            doneList.map((reminder) => (
              <View
                key={reminder._id}
                className='done-row pressable'
                onClick={() =>
                  Taro.navigateTo({ url: `/pages/item-detail/index?id=${reminder.itemId}` })
                }
              >
                <View className='done-row__check'>✓</View>
                <View className='done-row__body'>
                  <Text className='done-row__title ellipsis'>
                    {reminder.title ||
                      (reminder.kind === 'followup' ? '复诊提醒' : '保养记录')}
                  </Text>
                  <Text className='done-row__meta'>
                    {reminder.kind === 'followup'
                      ? `复诊 ${formatDate(reminder.nextDueAt)} · 已完成`
                      : `上次完成 ${formatDate(reminder.lastDoneAt)} · 下次 ${formatDate(reminder.nextDueAt)}`}
                  </Text>
                </View>
                <View className='icon-chevron done-row__arrow' />
              </View>
            ))
          ) : (
            <EmptyState title='还没有完成记录' description='完成一次保养后，会在这里留下记录。' />
          ))}
      </View>
    </View>
  )
}
