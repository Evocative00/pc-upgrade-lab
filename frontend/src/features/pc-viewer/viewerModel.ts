import type { CatalogModel } from '../catalog/catalogTypes.ts'
import { matchBoardModel, matchCatalogDesign, previews, type PreviewKey, type CaseKey } from './catalogDesigns.ts'
import type { DetailEntry } from '../builder/useCatalogDetails.ts'
import type { PartInput, PartType } from '../pc-scan/types.ts'
import { getPartTypeInfo } from '../pc/partCategories.ts'

export type ViewPart = Exclude<PartType, 'MONITOR'>
export type ViewSource = 'user' | 'ventus' | 'pulse' | CaseKey
export type ViewMode = 'assembled' | 'exploded'
export type ViewState = { mode: ViewMode; focus: ViewPart | null; glass: boolean; spin?: boolean }

export function showFanControl(state: ViewState, dedicatedGpu: boolean) {
  if (!state.focus) return state.mode === 'assembled'
  return state.focus === 'CASE' || state.focus === 'COOLER' || (state.focus === 'GPU' && dedicatedGpu)
}

// 모델명 검색 결과나 유사 SKU는 실물 외형을 선택하는 근거가 되지 않는다.
const products = {
  ventus: {
    type: 'GPU', canonicalId: 'c9cdf3a7-9d2b-3742-bc00-4906b0dddeef', sku: 'G5060-8V2C',
    name: 'MSI GeForce RTX 5060 8G VENTUS 2X OC', size: '197 × 120 × 41 mm',
    source: 'https://www.msi.com/Graphics-Card/GeForce-RTX-5060-8G-VENTUS-2X-OC/Specification',
  },
  pulse: {
    type: 'GPU', canonicalId: '74721e70-72ea-3613-8e19-4455485a72e3', sku: '11350-03-20G',
    name: 'SAPPHIRE PULSE Radeon RX 9060 XT OC 16GB', size: '240 × 111.25 × 46.08 mm',
    source: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9060-xt-16g-gddr6',
  },
  mag: {
    type: 'PSU', canonicalId: 'b398c8d7-2959-398b-90ac-136b4d00ee1c', sku: null,
    name: 'MSI MAG A650BN', size: '140 × 150 × 86 mm',
    source: 'https://www.msi.com/Power-Supply/MAG-A650BN/Specification',
  },
  pro: {
    type: 'STORAGE', canonicalId: '3439a6e8-ac3e-36ee-b8a6-541c2fc9e234', sku: 'MZ-V9P1T0BW',
    name: 'Samsung 990 PRO 1TB', size: '80 × 22 × 2.3 mm',
    source: 'https://www.samsung.com/sec/memory-storage/990-pro-nvme-ssd-d2c2/MZ-V9P1T0BW/',
  },
} as const

export type ProductDesign = keyof typeof products
const designKeys = Object.keys(products) as ProductDesign[]
const designs = { ...products, ...previews }
const designTypes = new Set<PartType>(Object.values(designs).map(item => item.type))
export type DesignKey = keyof typeof designs

const demos = {
  ventus: { GPU: 'ventus', STORAGE: 'pro', PSU: 'mag' },
  pulse: { GPU: 'pulse', STORAGE: 'pro', PSU: 'mag' },
  pop: { CASE: 'pop', MOTHERBOARD: 'tuf', COOLER: 'ak400', GPU: 'ventus', STORAGE: 'pro', PSU: 'mag' },
  ap201: { CASE: 'ap201', MOTHERBOARD: 'proRS', COOLER: 'u12s', GPU: 'pulse', STORAGE: 'pro', PSU: 'mag' },
  nr200: { CASE: 'nr200', MOTHERBOARD: 'edge', COOLER: 'l9a', GPU: 'ventus', STORAGE: 'pro' },
} as const

const examples = {
  CASE: '측면 유리 미들타워', MOTHERBOARD: 'ATX 메인보드', CPU: '데스크톱 CPU', COOLER: '타워형 공랭 쿨러',
  RAM: '메모리 모듈', GPU: '트리플 팬 그래픽카드', STORAGE: 'M.2 SSD', PSU: 'ATX 파워',
} satisfies Record<ViewPart, string>

export type ViewItem = {
  type: ViewPart
  label: string
  name: string
  design?: DesignKey
  product?: typeof designs[DesignKey]
  badge?: '전용 외형' | '모델 참고' | '참고 외형' | '미리보기'
  appearance: string
  count: number
  contextOnly: boolean
  note?: string
}

export function availableParts(parts: PartInput[]) {
  return parts.filter(part => part.type !== 'MONITOR' && part.displayName.trim() !== '')
}

// 저장 PC의 상세 조회와 PC 구성에서 전달된 제원에 동일한 제품 연결 기준을 적용한다.
export function viewerProductId(part: PartInput) {
  if (!designTypes.has(part.type) || part.matchStatus !== 'MATCHED' || part.recognitionLevel === 'SPEC_GROUP') return null
  if (part.recognitionLevel === 'MODEL' && part.type !== 'MOTHERBOARD') return null
  return part.catalogProductId || null
}

type Match = { design?: DesignKey; badge?: ViewItem['badge'] }

function matchProduct(part: PartInput, entries: Record<string, DetailEntry>, model?: CatalogModel): Match {
  if (part.type === 'MOTHERBOARD' && part.recognitionLevel === 'MODEL' && part.matchStatus === 'UNMATCHED' &&
      !part.catalogProductId && part.catalogModelId && model?.id === part.catalogModelId) {
    const design = matchBoardModel(model)
    return design ? { design, badge: '모델 참고' } : {}
  }
  const id = viewerProductId(part)
  if (!id) return {}
  const entry = entries[id]
  if (entry?.status !== 'done') return {}
  const { product } = entry.detail
  if (product.id !== id || product.type !== part.type) return {}
  const profile = matchCatalogDesign(product)
  if (profile && product.identityKind !== 'PHYSICAL_VARIANT') {
    return part.recognitionLevel === 'PHYSICAL_VARIANT' ? {} : { design: profile, badge: '모델 참고' }
  }
  if (product.identityKind !== 'PHYSICAL_VARIANT' || part.recognitionLevel === 'MODEL') return {}
  const design = profile ?? designKeys.find(key => {
    const item = products[key]
    return item.type === part.type && item.canonicalId === product.canonicalId && item.sku === product.partNumber
  })
  return design ? { design, badge: '전용 외형' } : {}
}

// 단독 비교는 원본 항목과 다른 새 객체를 만든다. 전체 보기로 돌아오면 원래 구성을 사용한다.
export function previewItem(item: ViewItem, key: PreviewKey): ViewItem {
  const product = previews[key]
  if (product.type !== item.type || key === item.design) return item
  return { ...item, design: key, product, name: product.name, badge: '미리보기', contextOnly: false, note: undefined }
}

// 모델링한 장착점이 없는 조합은 분해해서 제시한다. 호환성 API의 판정과는 독립적이다.
export function assemblyLimit(items: ViewItem[]) {
  const key = (type: ViewPart) => items.find(item => item.type === type)?.design
  const chassis = key('CASE')
  const board = key('MOTHERBOARD')
  if ((chassis === 'ap201' && board === 'tuf') || (chassis === 'nr200' && board && board !== 'edge')) {
    return '이 케이스에는 선택한 보드 크기의 장착 위치가 없어 분해 상태로 표시합니다.'
  }
  if (chassis === 'nr200' && key('PSU') === 'mag') {
    return 'NR200은 SFX 장착 위치만 재현해 ATX 파워를 분리해 표시합니다.'
  }
  const cooler = key('COOLER')
  if (chassis === 'nr200' && (cooler === 'u12s' || cooler === 'ak400')) {
    return '이 3D 모델에서는 타워형 쿨러와 NR200 측면 패널이 겹쳐 분해 상태로 표시합니다.'
  }
}

// 한 장면에 담을 수 있는 수만 표시한다. 초안, 카탈로그, 호환성 요청의 수량은 수정하지 않는다.
export function viewerItems(parts: PartInput[], entries: Record<string, DetailEntry>, source: ViewSource, model?: CatalogModel): ViewItem[] {
  const included = availableParts(parts)
  const sample = source !== 'user'
  const sampleDesigns: Partial<Record<ViewPart, DesignKey>> = sample ? demos[source] : {}
  const rowFor = (type: ViewPart) => included.find(part => part.type === type)
  function match(type: ViewPart): Match {
    if (sample) {
      const design = sampleDesigns[type]
      return design ? { design, badge: type === 'COOLER' ? '참고 외형' : '전용 외형' } : {}
    }
    const part = rowFor(type)
    return part ? matchProduct(part, entries, model) : {}
  }
  const chassis = match('CASE').design
  const board = match('MOTHERBOARD').design
  const compact = board === 'edge' || (!board && chassis === 'nr200')
  const items: ViewItem[] = []
  for (const type of Object.keys(examples) as ViewPart[]) {
    const rows = sample ? [] : included.filter(part => part.type === type)
    const contextOnly = !sample && !rows.length
    if (contextOnly && type !== 'CASE' && type !== 'MOTHERBOARD') continue
    const { design, badge } = match(type)
    const product = design && designs[design]
    const valid = rows.every(row => Number.isSafeInteger(row.quantity) && row.quantity > 0 && row.quantity <= 64)
    const total = rows.reduce((sum, part) => sum + part.quantity, 0)
    const count = type === 'RAM' ? sample ? 2 : valid ? Math.min(compact ? 2 : 4, total) : 1 : 1
    const appearance = type === 'PSU' && chassis === 'nr200' && !design ? 'SFX 파워'
      : type === 'MOTHERBOARD' && chassis === 'nr200' ? 'Mini-ITX 메인보드'
      : type === 'MOTHERBOARD' && chassis === 'ap201' ? 'Micro-ATX 메인보드' : examples[type]
    const name = product?.name ?? (rows.length ? rows[0].displayName.trim() : appearance)
    const note = contextOnly ? '위치를 이해할 수 있도록 예시 부품을 배치했습니다.'
      : !valid ? '수량을 확인할 수 없어 예시 한 개를 표시합니다.'
      : total > count ? `입력한 ${total}개 중 ${count}개만 표시합니다.`
      : rows.length > 1 ? `입력한 ${rows.length}개 항목을 공통 외형으로 표시합니다.` : undefined
    items.push({ type, label: getPartTypeInfo(type).label, name, count, design, product,
      appearance, badge, contextOnly, note })
  }
  return items
}
