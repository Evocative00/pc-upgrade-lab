import type { CatalogDetail, CatalogModel, CatalogProduct, CatalogSpecification } from '../catalog/catalogTypes.ts'
import { hasObservedReferencePrice, isCurrentPriceIncluded } from '../catalog/catalogPresentation.ts'
import type { PartType } from '../pc-scan/types.ts'
import { clearStaleVram } from '../pc/gpuVram.ts'
import { createManualDraft, getPartStatus, linkCatalog, linkCatalogModel, renameDraft, withEmptyRows } from '../pc/partDraft.ts'
import type { PartDraft } from '../pc/types.ts'

// SSD·HDD는 기존 화면 위치 ID다. 저장장치의 실제 종류를 뜻하지 않는다.
export type SlotId = 'CPU' | 'COOLER' | 'MOTHERBOARD' | 'RAM' | 'GPU' | 'SSD' | 'HDD' | 'PSU' | 'CASE' | 'MONITOR'
export type PickTarget = { slot: SlotId; draftKey: string | null; diagramIndex?: number }

export const SLOTS: readonly { id: SlotId; type: PartType; label: string }[] = [
  { id: 'CPU', type: 'CPU', label: 'CPU' },
  { id: 'COOLER', type: 'COOLER', label: '쿨러' },
  { id: 'MOTHERBOARD', type: 'MOTHERBOARD', label: '메인보드' },
  { id: 'RAM', type: 'RAM', label: '메모리' },
  { id: 'GPU', type: 'GPU', label: '그래픽카드' },
  { id: 'SSD', type: 'STORAGE', label: '저장장치 1' },
  { id: 'HDD', type: 'STORAGE', label: '저장장치 2' },
  { id: 'PSU', type: 'PSU', label: '파워' },
  { id: 'CASE', type: 'CASE', label: '케이스' },
  { id: 'MONITOR', type: 'MONITOR', label: '모니터' },
]

export function slotInfo(id: SlotId) {
  return SLOTS.find((slot) => slot.id === id)!
}

// 이름이 있는 입력 항목을 그림의 자리에 배치한다. 종류마다 첫 항목이 그 자리에 들어간다.
// 저장장치는 화면에서 고른 자리를 먼저 따르고, 나머지는 입력 순서로 배치한다.
// 현재 제원으로 SSD/HDD 종류를 확정하지 않으므로 위치만 표시한다.
export function assignSlots(drafts: PartDraft[]): Partial<Record<SlotId, PartDraft>> {
  const slots: Partial<Record<SlotId, PartDraft>> = {}
  const named = drafts.filter((draft) => draft.displayName.trim() !== '')
  for (const draft of named) {
    if (draft.type !== 'STORAGE') slots[draft.type] ??= draft
    else if (draft.visualSlot) slots[draft.visualSlot] ??= draft
  }
  for (const draft of named.filter((item) => item.type === 'STORAGE')) {
    if (Object.values(slots).includes(draft)) continue
    if (!slots.SSD) slots.SSD = draft
    else if (!slots.HDD) slots.HDD = draft
  }
  return slots
}

// 자리에 들어가지 못한 저장장치도 STORAGE 카탈로그에서 검색한다.
export function slotOfDraft(drafts: PartDraft[], draft: PartDraft): SlotId {
  const placed = Object.entries(assignSlots(drafts)).find(([, item]) => item.key === draft.key)
  return placed ? placed[0] as SlotId : draft.type === 'STORAGE' ? 'SSD' : draft.type
}

// 케이스 그림에 넣을 두 줄 라벨. 예: 'Ryzen 5 5500GT' → ['RYZEN 5', '5500GT']
export function chipLabel(modelName: string): [string, string] {
  const words = modelName.trim().split(/\s+/)
  if (words.length < 2) return [modelName.toUpperCase(), '']
  return [words.slice(0, -1).join(' ').toUpperCase(), words[words.length - 1]]
}

// 그림에는 모델을 알아볼 수 있는 짧은 이름만 쓴다. 입력값(displayName)은 바꾸지 않는다.
// 예: 'Intel(R) Core(TM) i5-13600KF' → 'i5-13600KF', 'NVIDIA GeForce RTX 5070 Ti' → 'RTX 5070 Ti'
// ponytail: 이름 패턴 추정이라 못 맞추면 상표·괄호만 걷어낸 원래 이름을 쓴다. 카탈로그 모델명 필드가 생기면 그걸로 대체.
export function shortPartName(type: PartType, name: string): string {
  const clean = name.replace(/\((?:R|TM|C)\)|[®™]/gi, '').replace(/\s+/g, ' ').trim()
  if (type === 'CPU') {
    const intel = clean.match(/\bi[3579]-\d{4,5}[A-Z]*\b/i) ?? clean.match(/\bUltra [3579] \d{3}[A-Z]*\b/i)
    if (intel) return intel[0]
    const ryzen = clean.match(/\bRyzen(?: Threadripper)?(?: \d)? (\d{4}[A-Z0-9]*)\b/i)
    if (ryzen) return `Ryzen ${ryzen[1]}`
  }
  if (type === 'GPU') {
    const gpu = clean.match(/\b(RTX|GTX|RX|Arc) ?([A-Z]?\d{3,4})((?: ?(?:Ti|SUPER|XTX|XT|GRE)\b)*)/i)
    if (gpu) {
      const brand = /^arc$/i.test(gpu[1]) ? 'Arc' : gpu[1].toUpperCase()
      return [brand, gpu[2].toUpperCase(), ...gpu[3].trim().split(/ +/).filter(Boolean)].join(' ')
    }
  }
  const trimmed = clean.replace(/\(.*?\)/g, '').replace(/\b\d+-Core\b|\bProcessor\b|\bwith Radeon Graphics\b/gi, '')
    .replace(/\s+/g, ' ').trim()
  return trimmed || name.trim()
}

type Specs = CatalogSpecification | PartDraft['specs']

// 사용자 PC의 1개당 용량을 우선한다. 미확인일 때만 카탈로그 제원으로 보완한다.
// 모르면 '미확인'으로 두고 0GB로 쓰지 않는다.
export function ramLabel(specs: Specs | null, catalog: Specs | null = null): [string, string] {
  const bytes = specs?.capacityBytes ?? specs?.moduleCapacityBytes ?? catalog?.moduleCapacityBytes
  const type = specs?.memoryType ?? catalog?.memoryType
  return [
    typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0
      ? `${Number((bytes / 1024 ** 3).toFixed(2))}GB` : '용량 미확인',
    typeof type === 'string' ? type : '',
  ]
}

const validQuantity = (quantity: number) => Number.isInteger(quantity) && quantity >= 1 && quantity <= 64

export type RamModuleView = { key: string; draftKey: string; quantity: number; name: string; label: [string, string] }

// 그림은 첫 두 모듈만 그린다. 실제 장착 수량과 메인보드 슬롯 수는 별개다.
export function ramModuleViews(drafts: PartDraft[], specificationOf: (draft: PartDraft) => Specs | null) {
  const modules: RamModuleView[] = []
  let installedCount = 0
  for (const draft of drafts) {
    if (draft.type !== 'RAM' || getPartStatus(draft) === 'empty' || !validQuantity(draft.quantity)) continue
    installedCount += draft.quantity
    for (let index = 0; index < draft.quantity && modules.length < 2; index += 1) {
      modules.push({ key: `${draft.key}:${index}`, draftKey: draft.key, quantity: draft.quantity, name: draft.displayName,
        label: ramLabel(draft.specs, specificationOf(draft)) })
    }
  }
  return { modules, installedCount }
}

// 검색을 열 때 대상을 고정한다. RAM은 그림에 표시된 모듈의 원래 입력 행을 따른다.
export function diagramTarget(drafts: PartDraft[], slot: SlotId, index = 0): PickTarget {
  const type = slotInfo(slot).type
  const diagramIndex = slot === 'HDD' ? 1 : index
  const candidates = drafts.filter(row => row.type === type)
  const placedKey = slot === 'RAM' ? ramModuleViews(candidates, () => null).modules[index]?.draftKey : assignSlots(drafts)[slot]?.key
  const available = candidates.filter(row => getPartStatus(row) === 'empty')
  const preferred = candidates[diagramIndex]
  const draftKey = placedKey ?? (available.includes(preferred) ? preferred.key : available[0]?.key ?? null)
  return { slot, draftKey, diagramIndex }
}

// 이전 버전은 배치도에서 연 창에 슬롯 이름만 보관했다. 표시와 적용에 같은 행을 사용한다.
export function resolvePickTarget(drafts: PartDraft[], target: PickTarget): PickTarget {
  return target.draftKey === null && target.diagramIndex === undefined ? diagramTarget(drafts, target.slot) : target
}

export type PriceLine = { draft: PartDraft; detail: CatalogDetail | null }

// 일반 부품은 장치 수, RAM은 동일 제품의 실제 모듈 합계를 판매 묶음 수로 바꿔 계산한다.
// 묶음이 딱 맞지 않거나 단위가 미확인이면 임의로 나누거나 올림하지 않는다.
export function priceTotal(lines: PriceLine[]): { currentKrw: number; pricedItems: number; unpriced: number; quantityNeedsCheck: number } {
  const { amountKrw, ...counts } = calculatePrices(lines, false)
  return { currentKrw: amountKrw, ...counts }
}

// 참고 합계는 확인한 판매가(과거 관측 포함)를 우선하고, 없을 때만 별도 참고가를 쓴다.
export function referencePriceTotal(lines: PriceLine[]): { referenceKrw: number; pricedItems: number; unpriced: number; quantityNeedsCheck: number } {
  const { amountKrw, ...counts } = calculatePrices(lines, true)
  return { referenceKrw: amountKrw, ...counts }
}

function calculatePrices(lines: PriceLine[], reference: boolean) {
  let currentKrw = 0
  let pricedItems = 0
  let unpriced = 0
  let quantityNeedsCheck = 0
  const ramGroups = new Map<string, { amount: number; kit: unknown; quantity: number; items: number; valid: boolean }>()
  function addPrice(amount: number, items: number) {
    if (Number.isSafeInteger(amount) && Number.isSafeInteger(currentKrw + amount)) {
      currentKrw += amount
      pricedItems += items
    } else quantityNeedsCheck += 1
  }
  for (const { draft, detail } of lines) {
    const observed = detail && (reference ? hasObservedReferencePrice(detail.product) : isCurrentPriceIncluded(detail.product))
      ? detail.product.currentPrice : null
    const estimate = reference && !observed ? detail?.product.referenceEstimate : null
    const price = observed ?? estimate
    if (!detail || detail.product.type !== draft.type || !price ||
      draft.catalogModelId && !draft.catalogProductId) {
      unpriced += 1
      continue
    }
    if (draft.type !== 'RAM') {
      if (validQuantity(draft.quantity)) addPrice(price.amountKrw * draft.quantity, 1)
      else quantityNeedsCheck += 1
      continue
    }
    const kit = estimate ? estimate.moduleCount === detail.specification.moduleCount ? estimate.moduleCount : undefined
      : detail.specification.moduleCount
    const group = ramGroups.get(detail.product.id) ?? {
      amount: price.amountKrw, kit, quantity: 0, items: 0, valid: true,
    }
    group.quantity += draft.quantity
    group.items += 1
    group.valid &&= validQuantity(draft.quantity) && group.amount === price.amountKrw &&
      group.kit === kit
    ramGroups.set(detail.product.id, group)
  }
  for (const { amount, kit, quantity, items, valid } of ramGroups.values()) {
    if (valid && typeof kit === 'number' && Number.isInteger(kit) && kit > 0 && quantity % kit === 0) {
      addPrice(amount * (quantity / kit), items)
    } else quantityNeedsCheck += 1
  }
  return { amountKrw: currentKrw, pricedItems, unpriced, quantityNeedsCheck }
}

// 최신 입력을 기준으로 연결한다. 검색 중 수량을 고쳤거나 항목을 지워도 옛 상태를 복원하지 않는다.
export function applyCatalogSelection(drafts: PartDraft[], target: PickTarget, product: CatalogProduct): PartDraft[] {
  return applySelection(drafts, target, product.type, (base) => clearStaleVram(base, linkCatalog(base, product)))
}

export function applyCatalogModelSelection(drafts: PartDraft[], target: PickTarget, model: CatalogModel): PartDraft[] {
  return applySelection(drafts, target, model.type, (base) => clearStaleVram(base, linkCatalogModel(base, model)))
}

export function manualDraftSelection(draft: PartDraft, input: string) {
  const name = input.trim()
  if (!name || name.length > 255) return null
  return clearStaleVram(draft, renameDraft(draft, name))
}

export function applyManualSelection(drafts: PartDraft[], target: PickTarget, input: string): PartDraft[] {
  return applySelection(drafts, target, slotInfo(target.slot).type, base => manualDraftSelection(base, input))
}

function applySelection(drafts: PartDraft[], savedTarget: PickTarget, type: PartType,
  link: (base: PartDraft) => PartDraft | null): PartDraft[] {
  const target = resolvePickTarget(drafts, savedTarget)
  if (slotInfo(target.slot).type !== type) return drafts
  const existing = drafts.find((draft) => draft.key === target.draftKey && draft.type === type)
  if (target.draftKey !== null && !existing) return drafts
  const empty = drafts.find((draft) => draft.type === type && getPartStatus(draft) === 'empty')
  const base = existing ?? empty ?? createManualDraft(type)
  const selected = link(base)
  if (!selected) return drafts
  const visualSlot = target.diagramIndex !== undefined && (target.slot === 'SSD' || target.slot === 'HDD')
    ? target.slot : base.visualSlot
  const linked = { ...selected, visualSlot }
  return drafts.some((draft) => draft.key === base.key)
    ? drafts.map((draft) => draft.key === base.key ? linked : draft)
    : withEmptyRows([...drafts, linked])
}
