/**
 * 首页
 * - 自定义导航 + 墨绿渐变头部
 * - 近期提醒（保修 + 保养）
 * - 快捷入口与最近更新的物品
 */
import { useMemo } from 'react'
import Taro, { useDidShow, usePullDownRefresh } from '@tarojs/taro'
import { Text, View } from '@tarojs/components'
import { useAppStore } from '@/store/useAppStore'
import { useDueEntries } from '@/hooks/useDueEntries'
import { completeFollowupReminder, completeReminder } from '@/services/reminder'
import { requestSubscribeMessage } from '@/services/notify'
import { formatMonthDay, formatWeekday, getGreeting } from '@/utils/date'
import { getWarrantyInfo } from '@/utils/warranty'
import { normalizeError } from '@/services/cloud'
import ItemCard from '@/components/ItemCard'
import DueCard from '@/components/DueCard'
import EmptyState from '@/components/EmptyState'
import type { DueEntry } from '@/types'
import './index.scss'

export default function HomePage() {
  const items = useAppStore((state) => state.items)
  const reminders = useAppStore((state) => state.reminders)
  const syncing = useAppStore((state) => state.syncing)
  const error = useAppStore((state) => state.error)
  const refresh = useAppStore((state) => state.refresh)
  const { actionable, actionableCount } = useDueEntries()

  // 状态栏高度：自定义导航需要手动留出安全距离
  const statusBarHeight = useMemo(() => {
    try {
      return Taro.getWindowInfo().statusBarHeight || 20
    } catch {
      return 20
    }
  }, [])

  const now = Date.now()
  const greeting = getGreeting(now)
  const dateLine = `${formatMonthDay(now)} · ${formatWeekday(now)}`
  const isH5Preview = process.env.TARO_ENV === 'h5'
  const syncText = isH5Preview
    ? 'H5 预览模式 · 演示数据'
    : syncing
    ? '正在同步云端数据'
    : error
    ? '当前显示本地缓存'
    : '数据已同步'
  const warrantyActiveCount = items.filter(
    (item) => item.status === 'active' && getWarrantyInfo(item, now).state === 'active'
  ).length
  const recentItems = items.slice(0, 3)

  useDidShow(() => {
    // 返回首页时静默刷新，保证提醒状态最新
    void refresh().catch(() => undefined)
  })

  usePullDownRefresh(async () => {
    try {
      await refresh()
    } finally {
      Taro.stopPullDownRefresh()
    }
  })

  /** 点击提醒打开对应物品详情 */
  const openItem = (itemId: string) => {
    Taro.navigateTo({ url: `/pages/item-detail/index?id=${itemId}` })
  }

  /** 完成一次保养：顺延周期并刷新全局数据 */
  const handleComplete = async (entry: DueEntry) => {
    if (!entry.reminderId) return
    const reminder = reminders.find((item) => item._id === entry.reminderId)
    if (!reminder) return

    // 在用户点击手势中请求一次订阅授权（未配置模板时直接跳过）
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
    } catch (completeError) {
      Taro.showToast({ title: normalizeError(completeError), icon: 'none' })
    } finally {
      Taro.hideLoading()
    }
  }

  return (
    <View className='home'>
      <View className='hero' style={{ paddingTop: `${statusBarHeight + 16}px` }}>
        <View className='hero__orb hero__orb--one' />
        <View className='hero__orb hero__orb--two' />

        <View className='hero__top'>
          <View className='hero__copy'>
            <Text className='hero__greet'>
              {greeting} · {dateLine}
            </Text>
            <Text className='hero__title'>把家里的每件东西{'\n'}都照看好</Text>
          </View>
        </View>

        <View
          className='hero__search pressable'
          onClick={() => Taro.navigateTo({ url: '/pages/search/index' })}
        >
          <View className='icon-search' />
          <Text className='hero__search-text'>搜索物品、品牌或购买年份</Text>
        </View>

        <View className='hero__stats'>
          <View className='hero__stat'>
            <Text className='hero__stat-num'>{items.length}</Text>
            <Text className='hero__stat-label'>在册物品</Text>
          </View>
          <View className='hero__line' />
          <View className='hero__stat'>
            <Text className='hero__stat-num'>{warrantyActiveCount}</Text>
            <Text className='hero__stat-label'>保修中</Text>
          </View>
          <View className='hero__line' />
          <View className='hero__stat'>
            <Text className='hero__stat-num'>{actionableCount}</Text>
            <Text className='hero__stat-label'>待处理</Text>
          </View>
        </View>

        <View className={`hero__syncline ${syncing ? 'hero__syncline--busy' : ''}`}>
          <View className='hero__sync-dot' />
          <Text>{syncText}</Text>
        </View>
      </View>

      <View className='home__body'>
        {error ? <View className='error-banner'>{error}</View> : null}

        <View className='section-wrap'>
          <View className='section-head'>
            <Text className='section-title'>近期提醒</Text>
            <View
              className='section-link'
              onClick={() => Taro.navigateTo({ url: '/pages/reminders/index' })}
            >
              <Text>全部</Text>
              <View className='icon-chevron' />
            </View>
          </View>

          {actionable.length > 0 ? (
            actionable.map((entry) => (
              <DueCard
                key={entry.key}
                entry={entry}
                onOpen={() => openItem(entry.itemId)}
                onComplete={handleComplete}
              />
            ))
          ) : (
            <View className='quiet-card'>
              <View className='quiet-card__mark' />
              <View className='quiet-card__text'>
                <Text className='quiet-card__title'>
                  {items.length ? '近期没有到期事项' : '从第一件物品开始建立档案'}
                </Text>
                <Text className='quiet-card__desc'>
                  {items.length
                    ? '保修与保养都在掌控之中，安心生活。'
                    : '拍下发票、填好保修期，之后到期会自动提醒。'}
                </Text>
              </View>
              <View
                className='mini-btn'
                onClick={() => Taro.navigateTo({ url: '/pages/item-edit/index' })}
              >
                {items.length ? '添加物品' : '现在添加'}
              </View>
            </View>
          )}
        </View>

        <View className='quick-grid'>
          <View
            className='quick-card quick-card--primary pressable'
            onClick={() => Taro.navigateTo({ url: '/pages/item-edit/index' })}
          >
            <View className='quick-card__icon icon-plus' />
            <Text className='quick-card__title'>添加物品</Text>
            <Text className='quick-card__sub'>拍照存档</Text>
          </View>
          <View
            className='quick-card pressable'
            onClick={() => Taro.navigateTo({ url: '/pages/reminders/index' })}
          >
            <View className='quick-card__icon icon-bell' />
            <Text className='quick-card__title'>提醒中心</Text>
            <Text className='quick-card__sub'>
              {actionableCount ? `${actionableCount} 项待处理` : '一切正常'}
            </Text>
          </View>
          <View
            className='quick-card pressable'
            onClick={() => Taro.navigateTo({ url: '/pages/manual-library/index' })}
          >
            <View className='quick-card__icon icon-stack' />
            <Text className='quick-card__title'>说明书库</Text>
            <Text className='quick-card__sub'>本地 / 在线</Text>
          </View>
        </View>

        <View className='section-wrap'>
          <View className='section-head'>
            <Text className='section-title'>最近更新</Text>
            <View
              className='section-link'
              onClick={() => Taro.switchTab({ url: '/pages/items/index' })}
            >
              <Text>全部物品</Text>
              <View className='icon-chevron' />
            </View>
          </View>

          {recentItems.length > 0 ? (
            recentItems.map((item) => (
              <ItemCard key={item._id} item={item} onClick={() => openItem(item._id)} />
            ))
          ) : (
            <EmptyState
              title='还没有物品档案'
              description='家电、数码、宠物、植物，都可以建一条档案。'
              actionText='添加第一件物品'
              onAction={() => Taro.navigateTo({ url: '/pages/item-edit/index' })}
            />
          )}
        </View>
      </View>
    </View>
  )
}
