/**
 * 新增 / 编辑物品
 * - 保修截止日自动计算
 * - 可选设置保养周期，保存时同步创建提醒
 * - 封面图压缩后上传云存储
 */
import { useEffect, useMemo, useState } from 'react'
import Taro, { useRouter } from '@tarojs/taro'
import { Image, Input, Picker, Text, Textarea, View } from '@tarojs/components'
import Button from '@taroify/core/button'
import type { Item, Reminder } from '@/types'
import {
  ADVANCE_DAY_OPTIONS,
  CYCLE_PRESETS,
  DEFAULT_ADVANCE_DAYS,
  WARRANTY_PRESETS
} from '@/constants'
import { useAppStore } from '@/store/useAppStore'
import { useTempUrls } from '@/hooks/useTempUrls'
import { createItem, fetchItem, setItemCover, updateItem } from '@/services/item'
import { fetchReminderByItem, removeReminder, saveReminder } from '@/services/reminder'
import { createAttachment } from '@/services/attachment'
import { requestSubscribeMessage } from '@/services/notify'
import { getCachedOpenid, normalizeError } from '@/services/cloud'
import { chooseImages, uploadItemImage } from '@/utils/image'
import { calcWarrantyEndAt } from '@/utils/warranty'
import { formatDate, parseDateInput, toDateInput } from '@/utils/date'
import { formatCycle } from '@/utils/format'
import CategoryChips from '@/components/CategoryChips'
import { getCategoryCapabilities } from '@/utils/category'
import './index.scss'

/** 字符串转非负整数 */
function toPositiveNumber(value: string): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0
}

export default function ItemEditPage() {
  const router = useRouter()
  const editId = (router.params.id || '') as string
  const isEdit = Boolean(editId)

  const categories = useAppStore((state) => state.settings.categories)
  const defaultAdvanceDays = useAppStore((state) => state.settings.defaultAdvanceDays)
  const refreshStore = useAppStore((state) => state.refresh)

  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [category, setCategory] = useState('appliance')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [purchaseDate, setPurchaseDate] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [warrantyMonths, setWarrantyMonths] = useState('')
  const [note, setNote] = useState('')

  const [cycleDays, setCycleDays] = useState('')
  const [reminderTitle, setReminderTitle] = useState('')
  const [advanceDays, setAdvanceDays] = useState(DEFAULT_ADVANCE_DAYS)
  const [existingReminder, setExistingReminder] = useState<Reminder>()

  const [coverPath, setCoverPath] = useState('')
  const [existingCover, setExistingCover] = useState('')
  const [coverCleared, setCoverCleared] = useState(false)
  const coverUrls = useTempUrls([existingCover])

  // 编辑模式：载入原有数据
  useEffect(() => {
    if (!editId) return
    let active = true
    setLoading(true)
    Promise.all([fetchItem(editId), fetchReminderByItem(editId)])
      .then(([item, reminder]) => {
        if (!active) return
        fillForm(item)
        setExistingReminder(reminder)
        if (reminder) {
          setCycleDays(String(reminder.cycleDays))
          setReminderTitle(reminder.title || '')
          setAdvanceDays(reminder.advanceDays)
        }
      })
      .catch((error) => {
        Taro.showToast({ title: normalizeError(error, '加载失败'), icon: 'none' })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
    // 仅在页面首次进入时加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId])

  useEffect(() => {
    if (!isEdit && defaultAdvanceDays) setAdvanceDays(defaultAdvanceDays)
  }, [defaultAdvanceDays, isEdit])

  /** 用云端数据填充表单 */
  const fillForm = (item: Item) => {
    setName(item.name)
    setCategory(item.category)
    setBrand(item.brand || '')
    setModel(item.model || '')
    setPurchaseDate(toDateInput(item.purchaseDate))
    setPurchasePrice(item.purchasePrice ? String(item.purchasePrice) : '')
    setWarrantyMonths(item.warrantyMonths ? String(item.warrantyMonths) : '')
    setNote(item.note || '')
    setExistingCover(item.coverFileID || '')
    Taro.setNavigationBarTitle({ title: '编辑物品' })
  }

  const warrantyEndAt = useMemo(() => {
    if (!getCategoryCapabilities(category).hasWarranty) return undefined
    return calcWarrantyEndAt(parseDateInput(purchaseDate), toPositiveNumber(warrantyMonths))
  }, [purchaseDate, warrantyMonths, category])

  const capabilities = getCategoryCapabilities(category)
  const purchaseDateLabel =
    category === 'pet' ? '领养/到家日期' : category === 'plant' ? '入手日期' : '购买日期'
  const priceLabel =
    category === 'pet' ? '领养/购买价格' : category === 'plant' ? '入手价格' : '购买价格'
  const reminderTitlePlaceholder =
    category === 'plant'
      ? '例如：施肥（选填）'
      : category === 'pet'
      ? '例如：驱虫（选填）'
      : '例如：清洗滤网（选填）'
  const isLivingThing = category === 'pet' || category === 'plant'
  const brandLabel = isLivingThing ? '商家/来源' : '品牌'
  const modelLabel = isLivingThing ? '品种' : '型号'
  const brandPlaceholder =
    category === 'pet' ? '例如：宠物店/领养' : category === 'plant' ? '例如：花市' : '例如：美的'
  const modelPlaceholder =
    category === 'pet' ? '例如：英短' : category === 'plant' ? '例如：琴叶榕' : '例如：KFR-35GW'

  /** 切换分类：宠物/植物不需要保修，自动清空保修月数 */
  const handleCategoryChange = (key: string) => {
    setCategory(key)
    if (!getCategoryCapabilities(key).hasWarranty) {
      setWarrantyMonths('')
    }
  }

  const today = toDateInput(Date.now())

  /** 选择封面 */
  const handleChooseCover = async () => {
    try {
      const paths = await chooseImages(1)
      if (paths[0]) {
        setCoverPath(paths[0])
        setCoverCleared(false)
      }
    } catch {
      // 用户取消
    }
  }

  /** 保存物品、提醒与封面 */
  const handleSave = async () => {
    if (saving) return
    if (!name.trim()) {
      Taro.showToast({ title: '请填写物品名称', icon: 'none' })
      return
    }

    const months = capabilities.hasWarranty ? toPositiveNumber(warrantyMonths) : 0
    const cycle = toPositiveNumber(cycleDays)

    // 保存动作本身是用户手势，可在此请求订阅消息授权（未配置模板会自动跳过）
    if (cycle > 0) {
      void requestSubscribeMessage()
    }

    setSaving(true)
    Taro.showLoading({ title: isEdit ? '保存中' : '创建中' })
    try {
      const draft = {
        name: name.trim(),
        category,
        brand: brand.trim() || undefined,
        model: model.trim() || undefined,
        purchaseDate: parseDateInput(purchaseDate),
        purchasePrice: purchasePrice ? Number(purchasePrice) : undefined,
        warrantyMonths: months,
        note: note.trim() || undefined
      }

      let itemId = editId
      if (isEdit) {
        await updateItem(editId, draft)
      } else {
        const created = await createItem(draft)
        itemId = created._id as string
      }

      // 保养周期：有周期则创建/更新，无周期则清除旧提醒
      if (cycle > 0) {
        await saveReminder(
          {
            itemId,
            title: reminderTitle.trim() || undefined,
            cycleDays: cycle,
            advanceDays,
            enabled: true,
            lastDoneAt: existingReminder?.lastDoneAt,
            purchaseDate: draft.purchaseDate
          },
          existingReminder
        )
      } else if (existingReminder?._id) {
        await removeReminder(existingReminder._id)
      }

      // 封面：新选择的图片上传并挂为附件
      if (coverPath) {
        const image = await uploadItemImage({
          src: coverPath,
          openid: getCachedOpenid(),
          itemId,
          type: 'photo'
        })
        await createAttachment({
          itemId,
          fileID: image.fileID,
          thumbFileID: image.thumbFileID,
          type: image.type,
          width: image.width,
          height: image.height,
          size: image.size
        })
        await setItemCover(itemId, image.fileID)
      } else if (coverCleared) {
        await setItemCover(itemId, undefined)
      }

      await refreshStore()
      Taro.hideLoading()
      Taro.showToast({ title: isEdit ? '已保存' : '已添加', icon: 'success' })
      setTimeout(() => Taro.navigateBack(), 500)
    } catch (error) {
      Taro.hideLoading()
      Taro.showToast({ title: normalizeError(error, '保存失败'), icon: 'none' })
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <View className='page-shell edit-loading'>
        <Text className='faint'>正在加载…</Text>
      </View>
    )
  }

  return (
    <View className='page-shell page-shell--form edit-page'>
      <View className='form-block'>
        <Text className='form-block__title'>基本信息</Text>

        <View className='field'>
          <View className='form-label'>
            <Text className='form-label__required'>物品名称</Text>
          </View>
          <Input
            className='form-input'
            value={name}
            placeholder='例如：客厅空调'
            placeholderClass='form-placeholder'
            maxlength={30}
            onInput={(event) => setName(event.detail.value)}
          />
        </View>

        <View className='field'>
          <Text className='form-label'>分类</Text>
          <CategoryChips
            categories={categories}
            value={category}
            includeAll={false}
            onChange={handleCategoryChange}
          />
        </View>

        <View className='field'>
          <Text className='form-label'>{brandLabel}</Text>
          <Input
            className='form-input'
            value={brand}
            placeholder={brandPlaceholder}
            placeholderClass='form-placeholder'
            maxlength={20}
            onInput={(event) => setBrand(event.detail.value)}
          />
        </View>

        <View className='field'>
          <Text className='form-label'>{modelLabel}</Text>
          <Input
            className='form-input'
            value={model}
            placeholder={modelPlaceholder}
            placeholderClass='form-placeholder'
            maxlength={40}
            onInput={(event) => setModel(event.detail.value)}
          />
        </View>
      </View>

      <View className='form-block'>
        <Text className='form-block__title'>
          {capabilities.hasWarranty
            ? '购买与保修'
            : category === 'pet'
            ? '领养信息'
            : '购买信息'}
        </Text>

        <View className='field'>
          <View className='form-label'>
            <Text>{purchaseDateLabel}</Text>
            {purchaseDate ? (
              <Text className='field__clear' onClick={() => setPurchaseDate('')}>
                清除
              </Text>
            ) : null}
          </View>
          <Picker
            mode='date'
            value={purchaseDate || today}
            start='2000-01-01'
            end={today}
            onChange={(event) => setPurchaseDate(event.detail.value)}
          >
            <View className='form-picker'>
              <Text className={purchaseDate ? '' : 'faint'}>
                {purchaseDate || `选择${purchaseDateLabel}`}
              </Text>
              <View className='icon-chevron' />
            </View>
          </Picker>
        </View>

        <View className='field'>
          <Text className='form-label'>{priceLabel}</Text>
          <Input
            className='form-input'
            type='digit'
            value={purchasePrice}
            placeholder='选填，单位元'
            placeholderClass='form-placeholder'
            onInput={(event) => setPurchasePrice(event.detail.value)}
          />
        </View>

        {capabilities.hasWarranty ? (
          <View className='field'>
            <Text className='form-label'>保修月数</Text>
            <View className='preset-row'>
              {WARRANTY_PRESETS.map((preset) => (
                <View
                  key={preset.months}
                  className={`chip chip--small ${
                    toPositiveNumber(warrantyMonths) === preset.months ? 'chip--active' : ''
                  }`}
                  onClick={() => setWarrantyMonths(String(preset.months))}
                >
                  {preset.label}
                </View>
              ))}
            </View>
            <Input
              className='form-input form-input--inline'
              type='number'
              value={warrantyMonths}
              placeholder='或直接填写月数，0 表示无保修'
              placeholderClass='form-placeholder'
              onInput={(event) => setWarrantyMonths(event.detail.value)}
            />
            {warrantyEndAt ? (
              <Text className='form-hint'>
                预计 {formatDate(warrantyEndAt)} 到期，保存后自动生成保修状态。
              </Text>
            ) : (
              <Text className='form-hint'>填写购买日期和保修月数后，会自动计算保修截止日。</Text>
            )}
          </View>
        ) : (
          <View className='field'>
            <Text className='form-hint'>
              宠物和植物不需要填写保修信息，可直接设置{capabilities.maintainLabel}周期。
            </Text>
          </View>
        )}
      </View>

      <View className='form-block'>
        <Text className='form-block__title'>{capabilities.maintainLabel}周期（选填）</Text>

        <View className='field'>
          <Text className='form-label'>多久{capabilities.maintainLabel}一次</Text>
          <View className='preset-row'>
            {CYCLE_PRESETS.map((preset) => (
              <View
                key={preset.days}
                className={`chip chip--small ${
                  toPositiveNumber(cycleDays) === preset.days ? 'chip--active' : ''
                }`}
                onClick={() => setCycleDays(String(preset.days))}
              >
                {preset.label}
              </View>
            ))}
          </View>
          <Input
            className='form-input form-input--inline'
            type='number'
            value={cycleDays}
            placeholder='自定义天数，留空表示不提醒'
            placeholderClass='form-placeholder'
            onInput={(event) => setCycleDays(event.detail.value)}
          />
          {toPositiveNumber(cycleDays) > 0 ? (
            <Text className='form-hint'>
              每 {formatCycle(toPositiveNumber(cycleDays))}提醒一次，完成后自动顺延。
            </Text>
          ) : null}
        </View>

        {toPositiveNumber(cycleDays) > 0 ? (
          <>
            <View className='field'>
              <Text className='form-label'>提醒名称</Text>
              <Input
                className='form-input'
                value={reminderTitle}
                placeholder={reminderTitlePlaceholder}
                placeholderClass='form-placeholder'
                maxlength={20}
                onInput={(event) => setReminderTitle(event.detail.value)}
              />
            </View>

            <View className='field field--last'>
              <Text className='form-label'>提前几天提醒</Text>
              <View className='preset-row'>
                {ADVANCE_DAY_OPTIONS.map((option) => (
                  <View
                    key={option}
                    className={`chip chip--small ${advanceDays === option ? 'chip--active' : ''}`}
                    onClick={() => setAdvanceDays(option)}
                  >
                    提前 {option} 天
                  </View>
                ))}
              </View>
            </View>
          </>
        ) : null}
      </View>

      <View className='form-block'>
        <Text className='form-block__title'>封面与备注</Text>

        <View className='field'>
          <Text className='form-label'>封面图</Text>
          <View className='cover-row'>
            <View className='cover-row__preview' onClick={handleChooseCover}>
              {coverPath ? (
                <Image className='cover-row__image' src={coverPath} mode='aspectFill' />
              ) : existingCover && !coverCleared ? (
                coverUrls[existingCover] ? (
                  <Image
                    className='cover-row__image'
                    src={coverUrls[existingCover]}
                    mode='aspectFill'
                  />
                ) : (
                  <View className='cover-row__placeholder'>封面</View>
                )
              ) : (
                <View className='icon-plus cover-row__plus' />
              )}
            </View>
            <View className='cover-row__actions'>
              <Text className='cover-row__hint'>
                {coverPath ? '已选择新封面' : existingCover && !coverCleared ? '已有封面' : '可选'}
              </Text>
              <View className='cover-row__buttons'>
                <View className='mini-btn' onClick={handleChooseCover}>
                  选择图片
                </View>
                {(coverPath || (existingCover && !coverCleared)) && (
                  <View
                    className='mini-btn mini-btn--ghost'
                    onClick={() => {
                      setCoverPath('')
                      setCoverCleared(Boolean(existingCover))
                    }}
                  >
                    移除
                  </View>
                )}
              </View>
            </View>
          </View>
          <Text className='form-hint'>自动压缩后上传云存储，换手机也不会丢。</Text>
        </View>

        <View className='field field--last'>
          <Text className='form-label'>备注</Text>
          <Textarea
            className='form-textarea'
            value={note}
            placeholder='购买渠道、维修电话、使用注意等'
            placeholderClass='form-placeholder'
            maxlength={200}
            autoHeight
            onInput={(event) => setNote(event.detail.value)}
          />
        </View>
      </View>

      <View className='footer-bar'>
        <Button color='primary' size='large' block loading={saving} onClick={handleSave}>
          {isEdit ? '保存修改' : '添加物品'}
        </Button>
      </View>
    </View>
  )
}
