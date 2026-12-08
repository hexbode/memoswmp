/**
 * 物品详情
 * 内容：基本信息、保修进度、保养提醒、照片/发票、维修保养时间线
 */
import { useCallback, useMemo, useState } from 'react'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { Image, Text, View } from '@tarojs/components'
import Button from '@taroify/core/button'
import Switch from '@taroify/core/switch'
import type { Attachment, Item, MaintenanceRecord, Reminder, WarrantyInfo } from '@/types'
import { ATTACHMENT_TYPES, MAX_ATTACHMENTS_PER_ITEM } from '@/constants'
import { useAppStore } from '@/store/useAppStore'
import { useTempUrls } from '@/hooks/useTempUrls'
import {
  deleteItem,
  fetchItem,
  setItemArchived,
  setItemCover
} from '@/services/item'
import {
  createAttachment,
  deleteAttachment,
  fetchAttachments
} from '@/services/attachment'
import { fetchRecords } from '@/services/record'
import {
  completeFollowupReminder,
  completeReminder,
  fetchRemindersByItem,
  setReminderEnabled
} from '@/services/reminder'
import { getCachedOpenid, getTempFileUrls, normalizeError } from '@/services/cloud'
import { requestSubscribeMessage } from '@/services/notify'
import { chooseImages, uploadItemImage } from '@/utils/image'
import { getFileExtension, manualDisplayName } from '@/utils/file'
import {
  buildManualSearchQuery,
  buildManualSearchUrl,
  getLinkHost,
  openExternalUrl,
  openManualAttachment
} from '@/utils/manual'
import { formatDate, formatDateTime, formatDaysLeft, formatMonthDay, daysUntil } from '@/utils/date'
import { addDueToCalendar } from '@/utils/calendar'
import {
  formatCycle,
  formatFileSize,
  formatMoney,
  getCategoryMeta
} from '@/utils/format'
import { getCategoryCapabilities, getRecordTypeMetaForCategory } from '@/utils/category'
import { getWarrantyInfo, warrantyStateLabel } from '@/utils/warranty'
import EmptyState from '@/components/EmptyState'
import './index.scss'

export default function ItemDetailPage() {
  const router = useRouter()
  const itemId = (router.params.id || '') as string

  const categories = useAppStore((state) => state.settings.categories)
  const refreshStore = useAppStore((state) => state.refresh)

  const [item, setItem] = useState<Item>()
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [records, setRecords] = useState<MaintenanceRecord[]>([])
  const [reminder, setReminder] = useState<Reminder>()
  const [followups, setFollowups] = useState<Reminder[]>([])
  const [loading, setLoading] = useState(true)

  const coverUrls = useTempUrls([item?.coverFileID])
  const photoAttachments = useMemo(
    () => attachments.filter((file) => file.type !== 'manual'),
    [attachments]
  )
  const manualAttachments = useMemo(
    () => attachments.filter((file) => file.type === 'manual'),
    [attachments]
  )
  const thumbUrls = useTempUrls(
    photoAttachments.map((file) => file.thumbFileID || file.fileID)
  )
  const followupMap = useMemo(() => {
    const map = new Map<string, Reminder>()
    followups.forEach((followup) => {
      if (followup.recordId) map.set(followup.recordId, followup)
    })
    return map
  }, [followups])

  const category = useMemo(
    () => getCategoryMeta(item?.category || 'other', categories),
    [item?.category, categories]
  )
  const capabilities = useMemo(
    () => getCategoryCapabilities(item?.category),
    [item?.category]
  )
  const purchaseDateLabel =
    item?.category === 'pet'
      ? '领养/到家日期'
      : item?.category === 'plant'
      ? '入手日期'
      : '购买日期'
  const priceLabel =
    item?.category === 'pet'
      ? '领养/购买价格'
      : item?.category === 'plant'
      ? '入手价格'
      : '购买价格'
  const maintainExample =
    item?.category === 'plant'
      ? '例如琴叶榕每 30 天施肥一次'
      : item?.category === 'pet'
      ? '例如橘猫每月驱虫一次'
      : '例如空调滤网每 90 天清洗一次'
  const warranty: WarrantyInfo = useMemo(
    () => (item ? getWarrantyInfo(item) : { state: 'none', percent: 0 }),
    [item]
  )

  const load = useCallback(async () => {
    if (!itemId) {
      setLoading(false)
      return
    }
    try {
      const [itemData, recordList, attachmentList, reminderList] = await Promise.all([
        fetchItem(itemId),
        fetchRecords(itemId),
        fetchAttachments(itemId),
        fetchRemindersByItem(itemId)
      ])
      setItem(itemData)
      setRecords(recordList)
      setAttachments(attachmentList)
      setReminder(reminderList.find((entry) => entry.kind === 'maintain'))
      setFollowups(reminderList.filter((entry) => entry.kind === 'followup'))
      Taro.setNavigationBarTitle({ title: itemData.name || '物品详情' })
    } catch (error) {
      // 弱网兜底：云端读取失败时，用本地摘要展示基础信息
      const cached = useAppStore.getState().items.find((entry) => entry._id === itemId)
      if (cached) {
        setItem({
          _id: cached._id,
          name: cached.name,
          category: cached.category,
          brand: cached.brand,
          model: cached.model,
          purchaseDate: cached.purchaseDate,
          warrantyMonths: cached.warrantyMonths,
          warrantyEndAt: cached.warrantyEndAt,
          status: cached.status,
          note: cached.note,
          coverFileID: cached.coverFileID,
          updatedAt: cached.updatedAt
        })
        // 提醒规则也有本地缓存，弱网时一并展示
        const cachedReminder = useAppStore
          .getState()
          .reminders.find((entry) => entry.itemId === itemId && entry.kind === 'maintain')
        if (cachedReminder) setReminder(cachedReminder)
        setFollowups(
          useAppStore
            .getState()
            .reminders.filter(
              (entry) => entry.itemId === itemId && entry.kind === 'followup'
            )
        )
        Taro.setNavigationBarTitle({ title: cached.name || '物品详情' })
        Taro.showToast({ title: '网络异常，显示本地缓存', icon: 'none' })
      } else {
        Taro.showToast({ title: normalizeError(error, '加载失败'), icon: 'none' })
      }
    } finally {
      setLoading(false)
    }
  }, [itemId])

  useDidShow(() => {
    void load()
  })

  /** 完成一次保养：下次到期自动顺延 */
  const handleComplete = async () => {
    if (!reminder) return
    // 用户点击手势中顺带请求订阅授权（未配置模板时自动跳过）
    void requestSubscribeMessage()
    Taro.showLoading({ title: '记录中' })
    try {
      await completeReminder(reminder)
      await load()
      await refreshStore()
      Taro.showToast({ title: '已记录完成', icon: 'success' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    } finally {
      Taro.hideLoading()
    }
  }

  /** 完成复诊提醒 */
  const handleCompleteFollowup = async (followup: Reminder) => {
    Taro.showLoading({ title: '记录中' })
    try {
      await completeFollowupReminder(followup)
      await load()
      await refreshStore()
      Taro.showToast({ title: '复诊已完成', icon: 'success' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    } finally {
      Taro.hideLoading()
    }
  }

  /** 启停保养提醒 */
  const handleToggle = async (enabled: boolean) => {
    if (!reminder?._id) return
    if (enabled) void requestSubscribeMessage()
    try {
      await setReminderEnabled(reminder._id, enabled)
      await load()
      await refreshStore()
      Taro.showToast({ title: enabled ? '提醒已开启' : '提醒已暂停', icon: 'none' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    }
  }

  /** 写入手机日历 */
  const handleCalendar = async () => {
    if (!reminder || !item) return
    try {
      await addDueToCalendar({
        itemName: item.name,
        title: reminder.title || '保养提醒',
        dueAt: reminder.nextDueAt,
        kind: 'maintain'
      })
      Taro.showToast({ title: '已写入手机日历', icon: 'success' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error, '写入失败或已取消'), icon: 'none' })
    }
  }

  /** 添加照片/发票 */
  const handleAddPhotos = async () => {
    const remaining = MAX_ATTACHMENTS_PER_ITEM - attachments.length
    if (remaining <= 0) {
      Taro.showToast({ title: `单件物品最多 ${MAX_ATTACHMENTS_PER_ITEM} 个附件`, icon: 'none' })
      return
    }

    let type: Attachment['type'] = 'photo'
    if (capabilities.hasWarranty) {
      try {
        const action = await Taro.showActionSheet({ itemList: ['添加实物照片', '添加发票'] })
        type = action.tapIndex === 1 ? 'invoice' : 'photo'
      } catch {
        return
      }
    }

    try {
      const paths = await chooseImages(remaining)
      if (!paths.length) return
      Taro.showLoading({ title: '上传中' })
      const openid = getCachedOpenid()
      let firstFileID = ''
      for (const src of paths) {
        const image = await uploadItemImage({ src, openid, itemId, type })
        await createAttachment({
          itemId,
          fileID: image.fileID,
          thumbFileID: image.thumbFileID,
          type: image.type,
          width: image.width,
          height: image.height,
          size: image.size
        })
        if (!firstFileID) firstFileID = image.fileID
      }
      if (!item?.coverFileID && firstFileID) {
        await setItemCover(itemId, firstFileID)
      }
      await load()
      await refreshStore()
      Taro.hideLoading()
      Taro.showToast({ title: '已保存', icon: 'success' })
    } catch (error) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(error, '上传失败'), icon: 'none' })
    }
  }

  /** 预览原图 */
  const handlePreview = async (attachment: Attachment) => {
    try {
      const map = await getTempFileUrls(photoAttachments.map((file) => file.fileID))
      const urls = photoAttachments
        .map((file) => map[file.fileID])
        .filter((url): url is string => Boolean(url))
      const current = map[attachment.fileID]
      if (current) {
        Taro.previewImage({ current, urls })
      }
    } catch (error) {
      Taro.showToast({ title: normalizeError(error, '预览失败'), icon: 'none' })
    }
  }

  /** 点击说明书：按品牌型号全网查找 */
  const handleSearchManual = async () => {
    if (!item) return
    await openExternalUrl(
      buildManualSearchUrl('bing', buildManualSearchQuery(item))
    )
  }

  /** 打开说明书：在线链接、图片、文档分别处理 */
  const handleOpenManual = (attachment: Attachment) => {
    void openManualAttachment(attachment)
  }

  /** 长按删除附件 */
  const handleDeleteAttachment = async (attachment: Attachment) => {
    const isManual = attachment.type === 'manual'
    const result = await Taro.showModal({
      title: isManual ? '删除说明书' : '删除照片',
      content: '删除后云存储文件也会被清理，确定继续吗？',
      confirmText: '删除',
      confirmColor: '#C2564A'
    })
    if (!result.confirm) return
    try {
      await deleteAttachment(attachment)
      if (item?.coverFileID === attachment.fileID) {
        const next = photoAttachments.find((file) => file.fileID !== attachment.fileID)
        await setItemCover(itemId, next?.fileID)
      }
      await load()
      await refreshStore()
      Taro.showToast({ title: '已删除', icon: 'success' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    }
  }

  /** 归档 / 恢复 */
  const handleArchive = async () => {
    if (!item) return
    const archived = item.status === 'active'
    const result = await Taro.showModal({
      title: archived ? '归档物品' : '恢复物品',
      content: archived
        ? '归档后不再出现在默认列表，也不会触发提醒，可随时恢复。'
        : '恢复后重新出现在在用列表中。',
      confirmText: archived ? '归档' : '恢复'
    })
    if (!result.confirm) return
    try {
      await setItemArchived(itemId, archived)
      await load()
      await refreshStore()
      Taro.showToast({ title: archived ? '已归档' : '已恢复', icon: 'success' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    }
  }

  /** 删除物品（含附件文件、记录、提醒） */
  const handleDelete = async () => {
    const result = await Taro.showModal({
      title: '删除物品',
      content: '将同时删除它的照片、维修记录和提醒，且无法恢复。确定删除吗？',
      confirmText: '删除',
      confirmColor: '#C2564A'
    })
    if (!result.confirm) return
    Taro.showLoading({ title: '删除中' })
    try {
      await deleteItem(itemId)
      await refreshStore()
      Taro.hideLoading()
      Taro.showToast({ title: '已删除', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 400)
    } catch (error) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(error, '删除失败'), icon: 'none' })
    }
  }

  if (loading && !item) {
    return (
      <View className='page-shell detail-loading'>
        <View className='detail-loading__shimmer' />
        <Text className='faint'>正在加载物品档案…</Text>
      </View>
    )
  }

  if (!item) {
    return (
      <View className='page-shell'>
        <EmptyState
          title='没有找到这件物品'
          description='可能已经被删除，返回列表看看其他物品。'
          actionText='返回'
          onAction={() => Taro.navigateBack()}
        />
      </View>
    )
  }

  return (
    <View className='page-shell page-shell--form detail-page'>
      {/* 顶部概览 */}
      <View className='detail-hero' style={{ backgroundColor: `${category.color}12` }}>
        <View className='detail-hero__main'>
          <View className='detail-hero__cover' style={{ backgroundColor: `${category.color}1A` }}>
            {item.coverFileID && coverUrls[item.coverFileID] ? (
              <Image
                className='detail-hero__image'
                src={coverUrls[item.coverFileID]}
                mode='aspectFill'
              />
            ) : (
              <Text className='detail-hero__initial' style={{ color: category.color }}>
                {item.name.slice(0, 1)}
              </Text>
            )}
          </View>
          <View className='detail-hero__info'>
            <View className='detail-hero__name-row'>
              <Text className='detail-hero__name'>{item.name}</Text>
              {item.status === 'archived' ? <Text className='tag'>已归档</Text> : null}
            </View>
            <Text className='detail-hero__meta'>
              {[category.label, item.brand, item.model].filter(Boolean).join(' · ')}
            </Text>
            <View className='detail-hero__tags'>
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
                  {item.warrantyMonths > 0 ? (
                    <Text className='tag tag--plain'>{item.warrantyMonths} 个月保修</Text>
                  ) : null}
                </>
              ) : (
                <Text className='tag tag--primary'>{capabilities.maintainLabel}</Text>
              )}
            </View>
          </View>
        </View>

        {capabilities.hasWarranty ? (
          <View className='detail-hero__warranty'>
            <View className='detail-hero__warranty-row'>
              <Text className='detail-hero__warranty-label'>
                {warranty.endAt ? `保修至 ${formatDate(warranty.endAt)}` : '尚未填写保修信息'}
              </Text>
              <Text
                className={`detail-hero__warranty-days ${
                  warranty.state === 'expired' ? 'detail-hero__warranty-days--expired' : ''
                }`}
              >
                {warranty.daysLeft !== undefined ? formatDaysLeft(warranty.daysLeft) : '—'}
              </Text>
            </View>
            <View className='detail-progress'>
              <View
                className={`detail-progress__bar ${
                  warranty.state === 'expired' ? 'detail-progress__bar--expired' : ''
                }`}
                style={{ width: `${warranty.state === 'none' ? 0 : warranty.percent}%` }}
              />
            </View>
          </View>
        ) : (
          <View className='detail-hero__warranty'>
            <View className='detail-hero__warranty-row'>
              <Text className='detail-hero__warranty-label'>
                上次{capabilities.maintainLabel}{' '}
                {formatDate(item.lastMaintainedAt, '还没有记录')}
              </Text>
              <Text className='detail-hero__warranty-days'>{records.length} 条记录</Text>
            </View>
          </View>
        )}
      </View>

      {/* 基本信息 */}
      <View className='section-wrap'>
        <View className='section-head'>
          <Text className='section-title'>基本信息</Text>
        </View>
        <View className='info-card'>
          <View className='info-row'>
            <Text className='info-row__label'>{purchaseDateLabel}</Text>
            <Text className='info-row__value'>{formatDate(item.purchaseDate)}</Text>
          </View>
          <View className='info-row'>
            <Text className='info-row__label'>{priceLabel}</Text>
            <Text className='info-row__value'>{formatMoney(item.purchasePrice)}</Text>
          </View>
          {capabilities.hasWarranty ? (
            <View className='info-row'>
              <Text className='info-row__label'>保修期限</Text>
              <Text className='info-row__value'>
                {item.warrantyMonths > 0 ? `${item.warrantyMonths} 个月` : '未填写'}
              </Text>
            </View>
          ) : null}
          <View className='info-row'>
            <Text className='info-row__label'>上次{capabilities.maintainLabel}</Text>
            <Text className='info-row__value'>{formatDate(item.lastMaintainedAt, '还没有记录')}</Text>
          </View>
          {item.note ? (
            <View className='info-row info-row--column'>
              <Text className='info-row__label'>备注</Text>
              <Text className='info-row__note'>{item.note}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* 保养提醒 */}
      <View className='section-wrap'>
        <View className='section-head'>
          <Text className='section-title'>{capabilities.maintainLabel}提醒</Text>
          {reminder ? (
            <Switch
              checked={reminder.enabled}
              size={22}
              activeColor='#2F7D62'
              onChange={handleToggle}
            />
          ) : null}
        </View>

        {reminder ? (
          <View className='reminder-card'>
            <View className='reminder-card__top'>
              <View>
                <Text className='reminder-card__title'>
                  {reminder.title || `定期${capabilities.maintainLabel}`}
                </Text>
                <Text className='reminder-card__cycle'>
                  每 {formatCycle(reminder.cycleDays)} · 提前 {reminder.advanceDays} 天提醒
                </Text>
              </View>
              <View className='reminder-card__next'>
                <Text className='reminder-card__next-day'>{formatMonthDay(reminder.nextDueAt)}</Text>
                <Text className='reminder-card__next-label'>
                  {formatDaysLeft(daysUntil(reminder.nextDueAt))}
                </Text>
              </View>
            </View>
            <View className='reminder-card__actions'>
              <View className='mini-btn mini-btn--solid' onClick={handleComplete}>
                完成本次
              </View>
              <View className='mini-btn mini-btn--ghost' onClick={handleCalendar}>
                写入日历
              </View>
              <View
                className='mini-btn mini-btn--ghost'
                onClick={() => Taro.navigateTo({ url: `/pages/item-edit/index?id=${itemId}` })}
              >
                修改周期
              </View>
            </View>
          </View>
        ) : (
          <View className='reminder-empty'>
            <Text className='reminder-empty__title'>还没有周期提醒</Text>
            <Text className='reminder-empty__desc'>
              给需要定期{capabilities.maintainLabel}的东西设置一个周期，{maintainExample}。
            </Text>
            <View
              className='mini-btn'
              onClick={() => Taro.navigateTo({ url: `/pages/item-edit/index?id=${itemId}` })}
            >
              设置{capabilities.maintainLabel}周期
            </View>
          </View>
        )}
      </View>

      {/* 照片与票据 */}
      <View className='section-wrap'>
        <View className='section-head'>
          <Text className='section-title'>
            {capabilities.hasWarranty ? '照片与票据' : '照片'}
            <Text className='section-sub'> {photoAttachments.length} 张</Text>
          </Text>
          <View className='section-link' onClick={handleAddPhotos}>
            <View className='icon-plus' />
            <Text>添加</Text>
          </View>
        </View>

        <View className='photo-grid'>
          {photoAttachments.map((attachment) => (
            <View
              className='photo-grid__item'
              key={attachment._id}
              onClick={() => handlePreview(attachment)}
              onLongPress={() => handleDeleteAttachment(attachment)}
            >
              {thumbUrls[attachment.thumbFileID || attachment.fileID] ? (
                <Image
                  className='photo-grid__image'
                  src={thumbUrls[attachment.thumbFileID || attachment.fileID]}
                  mode='aspectFill'
                />
              ) : (
                <View className='photo-grid__placeholder' />
              )}
              <Text className='photo-grid__badge'>
                {ATTACHMENT_TYPES.find((type) => type.value === attachment.type)?.label || '照片'}
              </Text>
            </View>
          ))}
          <View className='photo-grid__add' onClick={handleAddPhotos}>
            <View className='icon-plus' />
            <Text>{capabilities.hasWarranty ? '拍照 / 发票' : '添加照片'}</Text>
          </View>
        </View>
        <Text className='form-hint'>
          点开看原图，长按可删除。单件最多 {MAX_ATTACHMENTS_PER_ITEM} 个附件
          {capabilities.hasManual ? '（含说明书）' : ''}。
        </Text>
      </View>

      {/* 说明书：点击入口直接全网查找，已保存的说明书列在下方 */}
      {capabilities.hasManual ? (
      <View className='section-wrap'>
        <View className='manual-entry pressable' onClick={handleSearchManual}>
          <View className='manual-entry__icon'>
            <View className='icon-search' />
          </View>
          <View className='manual-entry__body'>
            <Text className='manual-entry__title'>说明书</Text>
            <Text className='manual-entry__desc'>
              点击按品牌型号全网查找
              {manualAttachments.length ? ` · 已保存 ${manualAttachments.length} 份` : ''}
            </Text>
          </View>
          <View className='icon-chevron manual-entry__arrow' />
        </View>

        {manualAttachments.length > 0 ? (
          <View className='manual-list'>
            {manualAttachments.map((attachment) => {
              const displayName = manualDisplayName(attachment)
              const isLink = Boolean(attachment.url)
              const extension = isLink
                ? '链接'
                : getFileExtension(displayName).toUpperCase() || 'FILE'
              return (
                <View
                  className='manual-item pressable'
                  key={attachment._id}
                  onClick={() => handleOpenManual(attachment)}
                  onLongPress={() => handleDeleteAttachment(attachment)}
                >
                  <View className='manual-item__icon'>{extension.slice(0, 4)}</View>
                  <View className='manual-item__body'>
                    <Text className='manual-item__name ellipsis'>{displayName}</Text>
                    <Text className='manual-item__meta'>
                      {isLink
                        ? `${getLinkHost(attachment.url as string)} · 在线链接`
                        : `${formatFileSize(attachment.size)} · 点击查看`}
                    </Text>
                  </View>
                  <View className='icon-chevron manual-item__arrow' />
                </View>
              )
            })}
          </View>
        ) : null}
        <Text className='form-hint'>
          点击「说明书」直接全网查找；已保存的说明书可在下方打开，长按删除。
        </Text>
      </View>
      ) : null}

      {/* 维修保养记录 */}
      <View className='section-wrap'>
        <View className='section-head'>
          <Text className='section-title'>
            {capabilities.recordSectionTitle}
            <Text className='section-sub'> {records.length} 条</Text>
          </Text>
          <View
            className='section-link'
            onClick={() =>
              Taro.navigateTo({ url: `/pages/record-edit/index?itemId=${itemId}` })
            }
          >
            <View className='icon-plus' />
            <Text>添加</Text>
          </View>
        </View>

        {records.length ? (
          <View className='timeline'>
            {records.map((record) => {
              const meta = getRecordTypeMetaForCategory(record.type, item.category)
              const followup = record._id ? followupMap.get(record._id) : undefined
              const followupAt = followup?.nextDueAt ?? record.followupAt
              return (
                <View
                  key={record._id}
                  className='timeline__item pressable'
                  onClick={() =>
                    Taro.navigateTo({
                      url: `/pages/record-edit/index?itemId=${itemId}&id=${record._id}`
                    })
                  }
                >
                  <View className='timeline__rail'>
                    <View className='timeline__dot' style={{ backgroundColor: meta.color }} />
                    <View className='timeline__line' />
                  </View>
                  <View className='timeline__body'>
                    <View className='timeline__head'>
                      <Text className='tag' style={{ color: meta.color, backgroundColor: `${meta.color}14` }}>
                        {meta.label}
                      </Text>
                      <Text className='timeline__date'>{formatDate(record.date)}</Text>
                      {record.cost ? (
                        <Text className='timeline__cost'>{formatMoney(record.cost)}</Text>
                      ) : null}
                    </View>
                    {record.note ? <Text className='timeline__note'>{record.note}</Text> : null}
                    <Text className='timeline__meta'>
                      {record.attachmentIds?.length
                        ? `${record.attachmentIds.length} 张照片`
                        : '无照片'}
                      {' · '}
                      {formatDateTime(record.createdAt)}
                    </Text>
                    {record.type === 'visit' && followupAt ? (
                      <View className='timeline__followup'>
                        <Text className='timeline__followup-text'>
                          复诊：{formatDate(followupAt)} ·{' '}
                          {followup?.notifyState === 'done'
                            ? '已完成'
                            : formatDaysLeft(daysUntil(followupAt))}
                        </Text>
                        {followup && followup.notifyState !== 'done' ? (
                          <Text
                            className='timeline__followup-done'
                            onClick={(event) => {
                              event.stopPropagation()
                              void handleCompleteFollowup(followup)
                            }}
                          >
                            完成
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                  <View className='icon-chevron timeline__arrow' />
                </View>
              )
            })}
          </View>
        ) : (
          <View className='records-empty'>
            <Text className='faint'>还没有相关记录</Text>
            <View
              className='mini-btn'
              onClick={() =>
                Taro.navigateTo({ url: `/pages/record-edit/index?itemId=${itemId}` })
              }
            >
              记一笔
            </View>
          </View>
        )}
      </View>

      {/* 底部操作 */}
      <View className='footer-bar'>
        <Button
          color='primary'
          size='large'
          block
          onClick={() => Taro.navigateTo({ url: `/pages/item-edit/index?id=${itemId}` })}
        >
          编辑物品
        </Button>
        <View className='mini-btn mini-btn--ghost' onClick={handleArchive}>
          {item.status === 'active' ? '归档' : '恢复'}
        </View>
        <View className='mini-btn detail-page__delete' onClick={handleDelete}>
          删除
        </View>
      </View>
    </View>
  )
}
