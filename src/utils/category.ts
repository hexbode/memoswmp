/**
 * 分类能力配置
 * 不同模块只展示适合它的功能：
 * - 家电/数码/其他：保修 + 维修/保养/更换/清洁记录
 * - 宠物：无保修，只有养护/清洁记录
 * - 植物：无保修，只有保养记录
 */
import { RECORD_TYPES } from '@/constants'
import type { RecordType } from '@/types'

export interface RecordTypeOption {
  value: RecordType
  label: string
  color: string
}

export interface CategoryCapabilities {
  /** 是否需要保修信息 */
  hasWarranty: boolean
  /** 是否支持说明书（上传/在线链接/全网搜索） */
  hasManual: boolean
  /** 可选的记录类型 */
  recordTypes: RecordType[]
  /** 分类下的记录类型自定义名称 */
  recordTypeLabels: Partial<Record<RecordType, string>>
  /** 详情页记录区块标题 */
  recordSectionTitle: string
  /** 「保养」在该分类下的叫法，例如宠物叫「养护」 */
  maintainLabel: string
}

const DEFAULT_CAPABILITIES: CategoryCapabilities = {
  hasWarranty: true,
  hasManual: true,
  recordTypes: ['repair', 'maintain', 'replace', 'clean'],
  recordTypeLabels: {},
  recordSectionTitle: '维修与保养记录',
  maintainLabel: '保养'
}

const CATEGORY_CAPABILITIES: Record<string, CategoryCapabilities> = {
  appliance: DEFAULT_CAPABILITIES,
  digital: DEFAULT_CAPABILITIES,
  other: DEFAULT_CAPABILITIES,
  pet: {
    hasWarranty: false,
    hasManual: false,
    recordTypes: ['maintain', 'visit'],
    recordTypeLabels: { maintain: '养护', visit: '就诊' },
    recordSectionTitle: '养护与就诊记录',
    maintainLabel: '养护'
  },
  plant: {
    hasWarranty: false,
    hasManual: false,
    recordTypes: ['maintain'],
    recordTypeLabels: { maintain: '保养' },
    recordSectionTitle: '保养记录',
    maintainLabel: '保养'
  }
}

/** 获取某个分类支持的功能 */
export function getCategoryCapabilities(category?: string): CategoryCapabilities {
  return CATEGORY_CAPABILITIES[category || ''] || DEFAULT_CAPABILITIES
}

/** 获取某个分类可选的记录类型（带分类专属名称） */
export function getRecordTypeOptions(category?: string): RecordTypeOption[] {
  const capabilities = getCategoryCapabilities(category)
  return capabilities.recordTypes.map((value) => {
    const base = RECORD_TYPES.find((option) => option.value === value) || RECORD_TYPES[0]
    return {
      value,
      label: capabilities.recordTypeLabels[value] || base.label,
      color: base.color
    }
  })
}

/** 获取单条记录在某个分类下的名称与颜色 */
export function getRecordTypeMetaForCategory(
  type: RecordType,
  category?: string
): RecordTypeOption {
  const capabilities = getCategoryCapabilities(category)
  const base = RECORD_TYPES.find((option) => option.value === type) || RECORD_TYPES[0]
  return {
    value: type,
    label: capabilities.recordTypeLabels[type] || base.label,
    color: base.color
  }
}
