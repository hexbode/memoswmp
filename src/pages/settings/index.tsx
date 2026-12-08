/**
 * 我的 / 设置
 * - 提醒偏好、订阅消息额度、手机日历
 * - 分类管理
 * - JSON 备份导出 / 导入
 * - 关于与隐私说明
 */
import { useState } from 'react'
import Taro, { useDidShow, usePullDownRefresh } from '@tarojs/taro'
import { Input, Picker, Text, View } from '@tarojs/components'
import Button from '@taroify/core/button'
import { ADVANCE_DAY_OPTIONS, BUILTIN_CATEGORIES, CUSTOM_CATEGORY_COLORS, REMINDER_CHANNEL_LABELS } from '@/constants'
import { APP_VERSION, hasSubscribeTemplate } from '@/config'
import { useAppStore } from '@/store/useAppStore'
import { useDueEntries } from '@/hooks/useDueEntries'
import { getSubscribeQuota } from '@/services/reminder'
import { requestSubscribeMessage } from '@/services/notify'
import {
  chooseBackupFile,
  executeImport,
  exportBackup,
  prepareImport
} from '@/services/backup'
import { normalizeError } from '@/services/cloud'
import { describeImportPlan } from '@/utils/backup'
import { addEntriesToCalendar } from '@/utils/calendar'
import { formatDateTime, formatDate } from '@/utils/date'
import { maskOpenid } from '@/utils/format'
import type { ReminderChannel } from '@/types'
import './index.scss'

const CHANNEL_OPTIONS: ReminderChannel[] = ['subscribe', 'calendar', 'inApp']

export default function SettingsPage() {
  const openid = useAppStore((state) => state.openid)
  const items = useAppStore((state) => state.items)
  const reminders = useAppStore((state) => state.reminders)
  const settings = useAppStore((state) => state.settings)
  const lastSyncAt = useAppStore((state) => state.lastSyncAt)
  const syncing = useAppStore((state) => state.syncing)
  const error = useAppStore((state) => state.error)
  const refresh = useAppStore((state) => state.refresh)
  const patchSettings = useAppStore((state) => state.patchSettings)
  const { all } = useDueEntries()

  const [quota, setQuota] = useState<number | null>(null)
  const [newCategory, setNewCategory] = useState('')
  const [busy, setBusy] = useState(false)
  const isH5Preview = process.env.TARO_ENV === 'h5'

  const loadQuota = () => {
    getSubscribeQuota()
      .then(setQuota)
      .catch(() => setQuota(null))
  }

  useDidShow(() => {
    void refresh().catch(() => undefined)
    loadQuota()
  })

  usePullDownRefresh(async () => {
    try {
      await refresh()
      loadQuota()
    } finally {
      Taro.stopPullDownRefresh()
    }
  })

  /** 修改提前提醒天数 */
  const handleAdvanceChange = async (index: number) => {
    const value = ADVANCE_DAY_OPTIONS[index]
    if (!value) return
    try {
      await patchSettings({ defaultAdvanceDays: value })
      Taro.showToast({ title: `已设为提前 ${value} 天`, icon: 'none' })
    } catch (changeError) {
      Taro.showToast({ title: normalizeError(changeError), icon: 'none' })
    }
  }

  /** 修改默认提醒渠道 */
  const handleChannelChange = async (index: number) => {
    const value = CHANNEL_OPTIONS[index]
    if (!value) return
    try {
      await patchSettings({ reminderChannel: value })
      Taro.showToast({ title: '已更新提醒方式', icon: 'none' })
    } catch (changeError) {
      Taro.showToast({ title: normalizeError(changeError), icon: 'none' })
    }
  }

  /** 请求订阅消息授权 */
  const handleSubscribe = async () => {
    if (!hasSubscribeTemplate()) {
      await Taro.showModal({
        title: '尚未配置模板',
        content:
          '请先在小程序后台申请「订阅消息」模板，并把模板 ID 填入 src/config/index.ts。当前仍可在应用内查看提醒。',
        showCancel: false
      })
      return
    }
    const result = await requestSubscribeMessage()
    loadQuota()
    if (result.accepted > 0) {
      Taro.showToast({ title: `已获得 ${result.accepted} 次推送额度`, icon: 'success' })
    } else {
      Taro.showToast({ title: '未开启订阅，仍可在应用内查看提醒', icon: 'none' })
    }
  }

  /** 批量写入未来到期日到手机日历 */
  const handleCalendar = async () => {
    const now = Date.now()
    const list = all.filter((entry) => entry.dueAt >= now && entry.dueAt <= now + 365 * 86400000)
    if (!list.length) {
      Taro.showToast({ title: '未来 12 个月没有到期事项', icon: 'none' })
      return
    }
    Taro.showLoading({ title: '写入日历' })
    try {
      const success = await addEntriesToCalendar(list)
      Taro.hideLoading()
      await Taro.showModal({
        title: '写入完成',
        content: `已向手机日历写入 ${success} 个事件。`,
        showCancel: false
      })
    } catch (calendarError) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(calendarError, '写入失败'), icon: 'none' })
    }
  }

  /** 新增自定义分类 */
  const handleAddCategory = async () => {
    const label = newCategory.trim()
    if (!label) {
      Taro.showToast({ title: '请输入分类名称', icon: 'none' })
      return
    }
    if (settings.categories.some((item) => item.label === label)) {
      Taro.showToast({ title: '分类已存在', icon: 'none' })
      return
    }
    const color = CUSTOM_CATEGORY_COLORS[settings.categories.length % CUSTOM_CATEGORY_COLORS.length]
    try {
      await patchSettings({
        categories: [
          ...settings.categories,
          { key: `custom_${Date.now()}`, label, color }
        ]
      })
      setNewCategory('')
      Taro.showToast({ title: '已添加分类', icon: 'success' })
    } catch (categoryError) {
      Taro.showToast({ title: normalizeError(categoryError), icon: 'none' })
    }
  }

  /** 删除自定义分类 */
  const handleRemoveCategory = async (key: string, label: string) => {
    if (BUILTIN_CATEGORIES.some((item) => item.key === key)) {
      Taro.showToast({ title: '内置分类不能删除', icon: 'none' })
      return
    }
    const result = await Taro.showModal({
      title: `删除「${label}」`,
      content: '分类删除后，原有物品会归到「其他」，数据不会丢失。',
      confirmText: '删除',
      confirmColor: '#C2564A'
    })
    if (!result.confirm) return
    try {
      await patchSettings({
        categories: settings.categories.filter((item) => item.key !== key)
      })
      Taro.showToast({ title: '已删除分类', icon: 'success' })
    } catch (categoryError) {
      Taro.showToast({ title: normalizeError(categoryError), icon: 'none' })
    }
  }

  /** 导出 JSON 备份 */
  const handleExport = async () => {
    if (busy) return
    setBusy(true)
    Taro.showLoading({ title: '生成备份' })
    try {
      const result = await exportBackup()
      Taro.hideLoading()
      if (result.shared) {
        Taro.showToast({ title: '已打开转发面板', icon: 'success' })
      } else {
        await Taro.showModal({
          title: '备份已生成',
          content:
            '文件已生成在云端。如果没有弹出转发面板，可以稍后重新导出，并选择「文件传输助手」保存。',
          showCancel: false
        })
      }
    } catch (exportError) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(exportError, '导出失败'), icon: 'none' })
    } finally {
      setBusy(false)
    }
  }

  /** 从聊天文件导入备份 */
  const handleImport = async () => {
    if (busy) return
    setBusy(true)
    Taro.showLoading({ title: '读取备份' })
    let validation
    try {
      validation = await chooseBackupFile()
    } catch (chooseError) {
      Taro.hideLoading()
      setBusy(false)
      const message = normalizeError(chooseError, '')
      if (message && !message.includes('cancel')) {
        Taro.showToast({ title: '读取文件失败', icon: 'none' })
      }
      return
    }
    Taro.hideLoading()

    if (!validation.ok || !validation.payload) {
      setBusy(false)
      await Taro.showModal({
        title: '备份不可用',
        content: validation.message,
        showCancel: false
      })
      return
    }

    try {
      const plan = await prepareImport(validation.payload)
      const confirm = await Taro.showModal({
        title: '确认导入',
        content: `${validation.message}\n\n${describeImportPlan(plan)}\n\n照片文件不包含在 JSON 备份中。`,
        confirmText: '开始导入'
      })
      if (!confirm.confirm) {
        setBusy(false)
        return
      }

      Taro.showLoading({ title: '导入中' })
      const result = await executeImport(validation.payload)
      Taro.hideLoading()
      await Taro.showModal({
        title: '导入完成',
        content: `成功写入 ${result.success} 条，失败 ${result.failed} 条。\n导入后会重新同步列表。`,
        showCancel: false
      })
      await refresh()
    } catch (importError) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(importError, '导入失败'), icon: 'none' })
    } finally {
      setBusy(false)
    }
  }

  /** 隐私说明 */
  const handlePrivacy = async () => {
    await Taro.showModal({
      title: '隐私与数据说明',
      content:
        '所有物品、照片和记录只保存在你自己的微信云开发环境中，按 openid 隔离。照片上传至云存储，数据库仅保存文件 ID。本小程序不会向第三方共享数据。',
      showCancel: false
    })
  }

  const advanceIndex = Math.max(
    0,
    ADVANCE_DAY_OPTIONS.indexOf(settings.defaultAdvanceDays)
  )
  const channelIndex = Math.max(0, CHANNEL_OPTIONS.indexOf(settings.reminderChannel))

  return (
    <View className='page-shell settings-page'>
      <View className='profile-card'>
        <View className='profile-card__avatar'>生</View>
        <View className='profile-card__info'>
          <Text className='profile-card__name'>生活管家</Text>
          <Text className='profile-card__id'>{maskOpenid(openid)}</Text>
        </View>
        <View className={`profile-card__status ${error ? 'profile-card__status--error' : ''}`}>
          <View className='profile-card__status-dot' />
          <Text>
            {isH5Preview ? '预览模式' : error ? '待同步' : syncing ? '同步中' : '已连接'}
          </Text>
        </View>
      </View>

      {error ? <View className='error-banner'>{error}</View> : null}

      <View className='stat-strip'>
        <View className='stat-strip__item'>
          <Text className='stat-strip__num'>{items.length}</Text>
          <Text className='stat-strip__label'>物品</Text>
        </View>
        <View className='stat-strip__item'>
          <Text className='stat-strip__num'>{reminders.length}</Text>
          <Text className='stat-strip__label'>提醒</Text>
        </View>
        <View className='stat-strip__item'>
          <Text className='stat-strip__num'>{formatDate(lastSyncAt, '—')}</Text>
          <Text className='stat-strip__label'>最近同步</Text>
        </View>
      </View>

      <View className='settings-section'>
        <Text className='settings-section__title'>提醒</Text>
        <View className='settings-card'>
          <Picker
            mode='selector'
            range={ADVANCE_DAY_OPTIONS.map((value) => `提前 ${value} 天`)}
            value={advanceIndex}
            onChange={(event) => handleAdvanceChange(Number(event.detail.value))}
          >
            <View className='settings-row'>
              <Text className='settings-row__label'>默认提前提醒</Text>
              <View className='settings-row__value'>
                <Text>提前 {settings.defaultAdvanceDays} 天</Text>
                <View className='icon-chevron' />
              </View>
            </View>
          </Picker>

          <Picker
            mode='selector'
            range={CHANNEL_OPTIONS.map((value) => REMINDER_CHANNEL_LABELS[value])}
            value={channelIndex}
            onChange={(event) => handleChannelChange(Number(event.detail.value))}
          >
            <View className='settings-row'>
              <Text className='settings-row__label'>默认提醒方式</Text>
              <View className='settings-row__value'>
                <Text>{REMINDER_CHANNEL_LABELS[settings.reminderChannel]}</Text>
                <View className='icon-chevron' />
              </View>
            </View>
          </Picker>

          <View className='settings-row settings-row--column'>
            <View className='settings-row__line'>
              <Text className='settings-row__label'>订阅消息</Text>
              <Text className='settings-row__hint'>
                {quota === null ? '—' : `剩余 ${quota} 次`}
              </Text>
            </View>
            <Button color='primary' size='small' onClick={handleSubscribe}>
              允许订阅提醒
            </Button>
            <Text className='settings-row__desc'>
              每授权一次获得一次推送机会；拒绝后仍可在首页与提醒中心看到提醒。
            </Text>
          </View>

          <View className='settings-row' onClick={handleCalendar}>
            <Text className='settings-row__label'>写入手机日历</Text>
            <View className='settings-row__value'>
              <Text className='faint'>未来 12 个月</Text>
              <View className='icon-chevron' />
            </View>
          </View>
        </View>
      </View>

      <View className='settings-section'>
        <Text className='settings-section__title'>分类管理</Text>
        <View className='settings-card'>
          <View className='category-list'>
            {settings.categories.map((category) => (
              <View
                key={category.key}
                className='category-chip'
                onLongPress={() => handleRemoveCategory(category.key, category.label)}
              >
                <View className='category-chip__dot' style={{ backgroundColor: category.color }} />
                <Text>{category.label}</Text>
              </View>
            ))}
          </View>
          <View className='category-add'>
            <Input
              className='category-add__input'
              value={newCategory}
              placeholder='新增分类，例如：乐器'
              placeholderClass='form-placeholder'
              maxlength={8}
              onInput={(event) => setNewCategory(event.detail.value)}
            />
            <View className='mini-btn' onClick={handleAddCategory}>
              添加
            </View>
          </View>
          <Text className='settings-row__desc'>长按自定义分类可删除，内置分类不可删除。</Text>
        </View>
      </View>

      <View className='settings-section'>
        <Text className='settings-section__title'>数据备份</Text>
        <View className='settings-card'>
          <View className='settings-row' onClick={handleExport}>
            <View>
              <Text className='settings-row__label'>导出 JSON 备份</Text>
              <Text className='settings-row__desc'>整库导出，可转发到文件传输助手</Text>
            </View>
            <View className='icon-chevron' />
          </View>
          <View className='settings-row' onClick={handleImport}>
            <View>
              <Text className='settings-row__label'>导入 JSON 备份</Text>
              <Text className='settings-row__desc'>按 _id 幂等写入，可先预览覆盖数量</Text>
            </View>
            <View className='icon-chevron' />
          </View>
          <View className='settings-row' onClick={() => void refresh()}>
            <Text className='settings-row__label'>从云端刷新</Text>
            <View className='settings-row__value'>
              <Text className='faint'>{formatDateTime(lastSyncAt)}</Text>
              <View className='icon-chevron' />
            </View>
          </View>
          <Text className='settings-row__desc settings-row__desc--block'>
            JSON 备份包含物品、记录、提醒与附件元数据，不包含照片文件本身。换环境后照片可能无法访问。
          </Text>
        </View>
      </View>

      <View className='settings-section'>
        <Text className='settings-section__title'>关于</Text>
        <View className='settings-card'>
          <View className='settings-row' onClick={handlePrivacy}>
            <Text className='settings-row__label'>隐私与数据说明</Text>
            <View className='icon-chevron' />
          </View>
          <View className='settings-row'>
            <Text className='settings-row__label'>版本</Text>
            <Text className='faint'>v{APP_VERSION}</Text>
          </View>
        </View>
      </View>

      <Text className='settings-footer'>生活管家 · 把每件东西照看好</Text>
    </View>
  )
}
