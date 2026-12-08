/**
 * 维修 / 保养记录编辑
 * - 支持新增与修改
 * - 照片上传云存储，挂在该记录下
 * - 保养/清洁记录可同时标记周期提醒完成
 */
import { useEffect, useMemo, useState } from 'react'
import Taro, { useRouter } from '@tarojs/taro'
import { Image, Input, Picker, Text, Textarea, View } from '@tarojs/components'
import Button from '@taroify/core/button'
import Switch from '@taroify/core/switch'
import type { Attachment, Item, MaintenanceRecord, RecordType, Reminder } from '@/types'
import { MAX_RECORD_PHOTOS } from '@/constants'
import {
  getCategoryCapabilities,
  getRecordTypeMetaForCategory,
  getRecordTypeOptions
} from '@/utils/category'
import { useAppStore } from '@/store/useAppStore'
import { useTempUrls } from '@/hooks/useTempUrls'
import { fetchItem } from '@/services/item'
import {
  createRecord,
  deleteRecord,
  fetchRecords,
  updateRecord
} from '@/services/record'
import {
  createAttachment,
  deleteAttachment,
  fetchAttachmentsByRecord
} from '@/services/attachment'
import { completeReminder, fetchReminderByItem, saveFollowupReminder } from '@/services/reminder'
import { getCachedOpenid, normalizeError } from '@/services/cloud'
import { chooseImages, uploadItemImage } from '@/utils/image'
import { parseDateInput, toDateInput } from '@/utils/date'
import './index.scss'

export default function RecordEditPage() {
  const router = useRouter()
  const itemId = (router.params.itemId || '') as string
  const recordId = (router.params.id || '') as string
  const isEdit = Boolean(recordId)

  const refreshStore = useAppStore((state) => state.refresh)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [item, setItem] = useState<Item>()
  const [reminder, setReminder] = useState<Reminder>()
  const [record, setRecord] = useState<MaintenanceRecord>()

  const [type, setType] = useState<RecordType>('maintain')
  const [date, setDate] = useState(toDateInput(Date.now()))
  const [cost, setCost] = useState('')
  const [note, setNote] = useState('')
  const [markMaintained, setMarkMaintained] = useState(true)
  const [followupAt, setFollowupAt] = useState('')
  const [followupAdvanceDays, setFollowupAdvanceDays] = useState(1)

  const [existingPhotos, setExistingPhotos] = useState<Attachment[]>([])
  const [newPhotos, setNewPhotos] = useState<string[]>([])
  const thumbUrls = useTempUrls(existingPhotos.map((photo) => photo.thumbFileID || photo.fileID))

  useEffect(() => {
    if (!itemId) {
      setLoading(false)
      return
    }
    let active = true
    const load = async () => {
      try {
        const [itemData, reminderData, records] = await Promise.all([
          fetchItem(itemId),
          fetchReminderByItem(itemId),
          fetchRecords(itemId)
        ])
        if (!active) return
        setItem(itemData)
        setReminder(reminderData)

        if (recordId) {
          const target = records.find((entry) => entry._id === recordId)
          if (target) {
            setRecord(target)
            setType(target.type)
            setDate(toDateInput(target.date))
            setCost(target.cost ? String(target.cost) : '')
            setNote(target.note || '')
            setFollowupAt(toDateInput(target.followupAt))
            setFollowupAdvanceDays(target.followupAdvanceDays || 1)
            const photos = await fetchAttachmentsByRecord(recordId)
            if (active) setExistingPhotos(photos)
            Taro.setNavigationBarTitle({ title: '编辑记录' })
          }
        } else {
          Taro.setNavigationBarTitle({
            title: getCategoryCapabilities(itemData.category).recordSectionTitle
          })
        }
      } catch (error) {
        // 新增记录时允许用本地缓存的物品信息兜底
        const cached = useAppStore.getState().items.find((entry) => entry._id === itemId)
        if (!recordId && cached) {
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
          Taro.setNavigationBarTitle({
            title: getCategoryCapabilities(cached.category).recordSectionTitle
          })
          Taro.showToast({ title: '网络异常，显示本地缓存', icon: 'none' })
        } else {
          Taro.showToast({ title: normalizeError(error, '加载失败'), icon: 'none' })
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [itemId, recordId])

  const photoCount = existingPhotos.length + newPhotos.length
  const capabilities = getCategoryCapabilities(item?.category)
  const typeOptions = (() => {
    const options = getRecordTypeOptions(item?.category)
    // 兼容历史数据：如果旧记录类型不在当前分类可选范围内，仍显示出来
    if (type && !options.some((option) => option.value === type)) {
      return [...options, getRecordTypeMetaForCategory(type, item?.category)]
    }
    return options
  })()
  const canMarkMaintained = Boolean(reminder) && (type === 'maintain' || type === 'clean')
  /** 切换记录类型：非就诊类型自动清空复诊日期 */
  const handleTypeChange = (value: RecordType) => {
    setType(value)
    if (value !== 'visit') {
      setFollowupAt('')
    }
  }
  const notePlaceholder =
    item?.category === 'pet'
      ? type === 'visit'
        ? '例如：医院、症状、用药和复诊时间…'
        : '例如：驱虫、洗澡、体重变化…'
      : item?.category === 'plant'
      ? '例如：施肥、换盆、光照和浇水情况…'
      : '保养内容、维修师傅、使用感受…'
  const dateValue = useMemo(() => date || toDateInput(Date.now()), [date])

  /** 选择新照片 */
  const handleAddPhotos = async () => {
    const remaining = MAX_RECORD_PHOTOS - photoCount
    if (remaining <= 0) {
      Taro.showToast({ title: `最多 ${MAX_RECORD_PHOTOS} 张照片`, icon: 'none' })
      return
    }
    try {
      const paths = await chooseImages(remaining)
      setNewPhotos((prev) => [...prev, ...paths].slice(0, MAX_RECORD_PHOTOS - existingPhotos.length))
    } catch {
      // 用户取消
    }
  }

  /** 删除已上传的照片 */
  const handleDeleteExistingPhoto = async (photo: Attachment) => {
    const result = await Taro.showModal({
      title: '删除照片',
      content: '删除后不可恢复，确定继续吗？',
      confirmText: '删除',
      confirmColor: '#C2564A'
    })
    if (!result.confirm || !recordId) return
    try {
      await deleteAttachment(photo)
      const remaining = existingPhotos.filter((item) => item._id !== photo._id)
      setExistingPhotos(remaining)
      await updateRecord(recordId, {
        itemId,
        type,
        date: parseDateInput(date) as number,
        cost: cost ? Number(cost) : undefined,
        note,
        attachmentIds: remaining.map((item) => item._id as string),
        followupAt: type === 'visit' ? parseDateInput(followupAt) : undefined,
        followupAdvanceDays:
          type === 'visit' && followupAt ? followupAdvanceDays : undefined
      })
      await refreshStore()
      Taro.showToast({ title: '已删除', icon: 'success' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    }
  }

  /** 保存记录 */
  const handleSave = async () => {
    if (saving) return
    const dateTs = parseDateInput(date)
    if (!dateTs) {
      Taro.showToast({ title: '请选择日期', icon: 'none' })
      return
    }

    setSaving(true)
    Taro.showLoading({ title: '保存中' })
    try {
      const baseAttachmentIds = existingPhotos.map((photo) => photo._id as string)
      let currentId = recordId
      const followupDate = type === 'visit' ? parseDateInput(followupAt) : undefined
      const followupDays = followupDate ? followupAdvanceDays : undefined

      if (isEdit) {
        await updateRecord(recordId, {
          itemId,
          type,
          date: dateTs,
          cost: cost ? Number(cost) : undefined,
          note,
          attachmentIds: baseAttachmentIds,
          followupAt: followupDate,
          followupAdvanceDays: followupDays
        })
      } else {
        const created = await createRecord({
          itemId,
          type,
          date: dateTs,
          cost: cost ? Number(cost) : undefined,
          note,
          attachmentIds: [],
          followupAt: followupDate,
          followupAdvanceDays: followupDays
        })
        currentId = created._id as string
      }

      // 上传新增照片并挂到记录下
      if (newPhotos.length) {
        const openid = getCachedOpenid()
        const uploadedIds: string[] = []
        for (const src of newPhotos) {
          const image = await uploadItemImage({ src, openid, itemId })
          const attachment = await createAttachment({
            itemId,
            recordId: currentId,
            fileID: image.fileID,
            thumbFileID: image.thumbFileID,
            type: image.type,
            width: image.width,
            height: image.height,
            size: image.size
          })
          if (attachment._id) uploadedIds.push(attachment._id)
        }
        await updateRecord(currentId, {
          itemId,
          type,
          date: dateTs,
          cost: cost ? Number(cost) : undefined,
          note,
          attachmentIds: [...baseAttachmentIds, ...uploadedIds],
          followupAt: followupDate,
          followupAdvanceDays: followupDays
        })
      }

      // 复诊提醒：就诊记录有复诊日期时创建/更新，否则清理
      await saveFollowupReminder({
        itemId,
        recordId: currentId,
        followupAt: type === 'visit' ? followupDate : undefined,
        advanceDays: followupAdvanceDays
      })

      // 同步标记保养完成
      if (canMarkMaintained && markMaintained && reminder) {
        await completeReminder(reminder)
      }

      await refreshStore()
      Taro.hideLoading()
      Taro.showToast({ title: '已保存', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 500)
    } catch (error) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(error, '保存失败'), icon: 'none' })
    } finally {
      setSaving(false)
    }
  }

  /** 删除整条记录 */
  const handleDelete = async () => {
    if (!record) return
    const result = await Taro.showModal({
      title: '删除记录',
      content: '记录及其照片会被删除，确定继续吗？',
      confirmText: '删除',
      confirmColor: '#C2564A'
    })
    if (!result.confirm) return
    Taro.showLoading({ title: '删除中' })
    try {
      await deleteRecord(record)
      await refreshStore()
      Taro.hideLoading()
      Taro.showToast({ title: '已删除', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 400)
    } catch (error) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    }
  }

  if (loading) {
    return (
      <View className='page-shell record-loading'>
        <Text className='faint'>正在加载…</Text>
      </View>
    )
  }

  return (
    <View className='page-shell page-shell--form record-page'>
      <View className='record-head'>
        <Text className='record-head__label'>记录对象</Text>
        <Text className='record-head__name'>{item?.name || '物品'}</Text>
      </View>

      <View className='record-block'>
        <View className='record-field'>
          <Text className='form-label'>类型</Text>
          <View className='record-types'>
            {typeOptions.map((option) => (
              <View
                key={option.value}
                className={`chip ${type === option.value ? 'chip--active' : ''}`}
                onClick={() => handleTypeChange(option.value)}
              >
                {option.label}
              </View>
            ))}
          </View>
        </View>

        <View className='record-field'>
          <Text className='form-label'>日期</Text>
          <Picker
            mode='date'
            value={dateValue}
            end={toDateInput(Date.now())}
            onChange={(event) => setDate(event.detail.value)}
          >
            <View className='form-picker'>
              <Text>{dateValue}</Text>
              <View className='icon-chevron' />
            </View>
          </Picker>
        </View>

        {type === 'visit' ? (
          <View className='record-field'>
            <View className='form-label'>
              <Text>复诊日期</Text>
              {followupAt ? (
                <Text className='record-clear' onClick={() => setFollowupAt('')}>
                  清除
                </Text>
              ) : null}
            </View>
            <Picker
              mode='date'
              value={followupAt || dateValue}
              start={dateValue}
              end='2035-12-31'
              onChange={(event) => setFollowupAt(event.detail.value)}
            >
              <View className='form-picker'>
                <Text className={followupAt ? '' : 'faint'}>
                  {followupAt || '选填，设置复诊提醒'}
                </Text>
                <View className='icon-chevron' />
              </View>
            </Picker>
            {followupAt ? (
              <View className='followup-presets'>
                {[1, 3, 7].map((days) => (
                  <View
                    key={days}
                    className={`chip chip--small ${
                      followupAdvanceDays === days ? 'chip--active' : ''
                    }`}
                    onClick={() => setFollowupAdvanceDays(days)}
                  >
                    提前 {days} 天
                  </View>
                ))}
              </View>
            ) : null}
            <Text className='form-hint'>
              设置后会出现在首页和提醒中心，并在复诊前提醒。
            </Text>
          </View>
        ) : null}

        <View className='record-field'>
          <Text className='form-label'>费用（选填）</Text>
          <Input
            className='form-input'
            type='digit'
            value={cost}
            placeholder='例如：120'
            placeholderClass='form-placeholder'
            onInput={(event) => setCost(event.detail.value)}
          />
        </View>

        <View className='record-field'>
          <Text className='form-label'>备注</Text>
          <Textarea
            className='form-textarea'
            value={note}
            placeholder={notePlaceholder}
            placeholderClass='form-placeholder'
            maxlength={200}
            autoHeight
            onInput={(event) => setNote(event.detail.value)}
          />
        </View>
      </View>

      <View className='record-block'>
        <View className='record-block__head'>
          <Text className='record-block__title'>照片</Text>
          <Text className='faint'>{photoCount} / {MAX_RECORD_PHOTOS}</Text>
        </View>
        <View className='record-photos'>
          {existingPhotos.map((photo) => (
            <View
              className='record-photos__item'
              key={photo._id}
              onClick={() => {
                const url = thumbUrls[photo.thumbFileID || photo.fileID]
                if (url) Taro.previewImage({ current: url, urls: Object.values(thumbUrls) })
              }}
              onLongPress={() => handleDeleteExistingPhoto(photo)}
            >
              {thumbUrls[photo.thumbFileID || photo.fileID] ? (
                <Image
                  className='record-photos__image'
                  src={thumbUrls[photo.thumbFileID || photo.fileID]}
                  mode='aspectFill'
                />
              ) : (
                <View className='record-photos__placeholder' />
              )}
            </View>
          ))}
          {newPhotos.map((src) => (
            <View className='record-photos__item' key={src}>
              <Image className='record-photos__image' src={src} mode='aspectFill' />
              <View
                className='record-photos__remove'
                onClick={() => setNewPhotos((prev) => prev.filter((path) => path !== src))}
              >
                ×
              </View>
            </View>
          ))}
          {photoCount < MAX_RECORD_PHOTOS ? (
            <View className='record-photos__add' onClick={handleAddPhotos}>
              <View className='icon-plus' />
              <Text>添加</Text>
            </View>
          ) : null}
        </View>
        <Text className='form-hint'>点开看大图，长按已上传的照片可删除。</Text>
      </View>

      {canMarkMaintained ? (
        <View className='record-block record-block--row'>
          <View className='record-maintain'>
            <Text className='record-maintain__title'>
              同时标记{capabilities.maintainLabel}已完成
            </Text>
            <Text className='record-maintain__desc'>
              下次到期日会从今天起按周期自动顺延。
            </Text>
          </View>
          <Switch
            checked={markMaintained}
            size={22}
            activeColor='#2F7D62'
            onChange={setMarkMaintained}
          />
        </View>
      ) : null}

      <View className='footer-bar'>
        {isEdit ? (
          <View className='mini-btn record-page__delete' onClick={handleDelete}>
            删除
          </View>
        ) : null}
        <Button color='primary' size='large' block loading={saving} onClick={handleSave}>
          {isEdit ? '保存记录' : '记一笔'}
        </Button>
      </View>
    </View>
  )
}
