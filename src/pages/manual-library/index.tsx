/**
 * 说明书库
 * 汇总所有物品的本地说明书与在线链接，支持关键词搜索、打开与删除
 */
import { useCallback, useMemo, useState } from 'react'
import Taro, { useDidShow, usePullDownRefresh } from '@tarojs/taro'
import { Input, Text, View } from '@tarojs/components'
import type { Attachment } from '@/types'
import { useAppStore } from '@/store/useAppStore'
import { deleteAttachment, fetchAllManuals } from '@/services/attachment'
import { normalizeError } from '@/services/cloud'
import { getFileExtension, manualDisplayName } from '@/utils/file'
import { getLinkHost, openManualAttachment } from '@/utils/manual'
import { formatFileSize } from '@/utils/format'
import EmptyState from '@/components/EmptyState'
import './index.scss'

export default function ManualLibraryPage() {
  const items = useAppStore((state) => state.items)
  const [manuals, setManuals] = useState<Attachment[]>([])
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)

  const itemMap = useMemo(() => new Map(items.map((item) => [item._id, item])), [items])

  const load = useCallback(async () => {
    try {
      setManuals(await fetchAllManuals())
    } catch (error) {
      Taro.showToast({ title: normalizeError(error, '加载失败'), icon: 'none' })
    } finally {
      setLoading(false)
    }
  }, [])

  useDidShow(() => {
    void load()
  })

  usePullDownRefresh(async () => {
    try {
      await load()
    } finally {
      Taro.stopPullDownRefresh()
    }
  })

  const linkCount = manuals.filter((manual) => Boolean(manual.url)).length
  const fileCount = manuals.length - linkCount

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return manuals
    return manuals.filter((manual) => {
      const item = itemMap.get(manual.itemId)
      const text = [
        manualDisplayName(manual),
        item?.name,
        item?.brand,
        item?.model,
        manual.url ? getLinkHost(manual.url) : ''
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return text.includes(query)
    })
  }, [manuals, itemMap, keyword])

  const handleDelete = async (manual: Attachment) => {
    const result = await Taro.showModal({
      title: '删除说明书',
      content: '删除后不可恢复；在线链接只会删除记录，不影响原网页。',
      confirmText: '删除',
      confirmColor: '#C2564A'
    })
    if (!result.confirm) return
    try {
      await deleteAttachment(manual)
      await load()
      Taro.showToast({ title: '已删除', icon: 'success' })
    } catch (error) {
      Taro.showToast({ title: normalizeError(error), icon: 'none' })
    }
  }

  return (
    <View className='page-shell manual-library'>
      <View className='manual-library__header'>
        <Text className='manual-library__title'>说明书库</Text>
        <Text className='manual-library__sub'>
          {manuals.length} 份 · {fileCount} 本地 / {linkCount} 在线
        </Text>

        <View className='manual-library__search'>
          <View className='icon-search manual-library__search-icon' />
          <Input
            className='manual-library__input'
            value={keyword}
            placeholder='搜索说明书、物品、品牌或型号'
            placeholderClass='form-placeholder'
            confirmType='search'
            onInput={(event) => setKeyword(event.detail.value)}
          />
          {keyword ? (
            <View className='manual-library__clear' onClick={() => setKeyword('')}>
              ×
            </View>
          ) : null}
        </View>
      </View>

      <View className='manual-library__list'>
        {loading && !manuals.length ? (
          <Text className='manual-library__loading'>正在加载说明书…</Text>
        ) : filtered.length ? (
          filtered.map((manual) => {
            const item = itemMap.get(manual.itemId)
            const isLink = Boolean(manual.url)
            const extension = isLink
              ? '链接'
              : getFileExtension(manualDisplayName(manual)).toUpperCase() || 'FILE'
            const itemLabel = item
              ? [item.name, item.brand, item.model].filter(Boolean).join(' · ')
              : '未知物品'
            return (
              <View
                className='manual-card pressable'
                key={manual._id}
                onClick={() => void openManualAttachment(manual)}
                onLongPress={() => handleDelete(manual)}
              >
                <View
                  className={`manual-card__icon ${
                    isLink ? 'manual-card__icon--link' : ''
                  }`}
                >
                  {extension.slice(0, 4)}
                </View>
                <View className='manual-card__body'>
                  <Text className='manual-card__name ellipsis'>
                    {manualDisplayName(manual)}
                  </Text>
                  <Text className='manual-card__item ellipsis'>{itemLabel}</Text>
                  <Text className='manual-card__meta'>
                    {isLink
                      ? `${getLinkHost(manual.url as string)} · 在线链接`
                      : `${formatFileSize(manual.size)} · 本地文件`}
                  </Text>
                </View>
                <View className='icon-chevron manual-card__arrow' />
              </View>
            )
          })
        ) : manuals.length ? (
          <EmptyState
            title='没有找到说明书'
            description={`没有名称包含「${keyword}」的说明书，换个关键词试试。`}
          />
        ) : (
          <EmptyState
            title='还没有说明书'
            description='在物品详情页点击「说明书」即可全网查找；已保存或导入的说明书会显示在这里。'
            actionText='去物品'
            onAction={() => Taro.switchTab({ url: '/pages/items/index' })}
          />
        )}
      </View>
    </View>
  )
}
