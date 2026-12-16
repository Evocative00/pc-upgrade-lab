import {
  buildCompatibilityRequest, localCompatibilityChecks, ramDraftsForCheck,
  type CompatibilityCheck, type CompatibilityResult,
} from '../builder/compatibility.ts'
import {
  buildCompatibilityGuide, checkedTypes, compatibilityScope,
  type CheckDisplayStatus, type CompatibilityGuide, type CompatibilityScope,
} from '../builder/compatibilityGuide.ts'
import { useCompatibility, type CompatibilityState } from '../builder/useCompatibility.ts'
import type { PartInput, PartType } from '../pc-scan/types.ts'
import { getPartStatus } from '../pc/partDraft.ts'
import type { PartDraft } from '../pc/types.ts'
import type { UpgradePlan } from './upgradeRecommendation.ts'

// 검사 상태와 최종 구성 행의 표시를 구분한다. 입력 대기와 검사 제외는 호환 통과가 아니다.
type PartStatus = CheckDisplayStatus | 'UNCHECKED'

export const COMPAT_TEXT: Record<PartStatus, string> = {
  COMPATIBLE: '호환', INFO: '미확인', NEEDS_CHECK: '확인 필요', INCOMPATIBLE: '비호환', UNCHECKED: '검사 제외', WAITING: '입력 대기',
}
export const COMPAT_CLASS: Record<PartStatus, string> = {
  COMPATIBLE: 'pass', INFO: 'info', NEEDS_CHECK: 'unknown', INCOMPATIBLE: 'fail', UNCHECKED: 'unchecked', WAITING: 'unchecked',
}
const SINGLE_FIELDS: Record<string, PartType> = {
  cpuProductId: 'CPU', motherboardProductId: 'MOTHERBOARD', gpuProductId: 'GPU', psuProductId: 'PSU', caseProductId: 'CASE',
}
const RANK: Record<CheckDisplayStatus, number> = { COMPATIBLE: 0, INFO: 1, WAITING: 2, NEEDS_CHECK: 3, INCOMPATIBLE: 4 }

// 최종 구성 부품 하나의 검사 상태. 검사 대상이 아니거나 검사 중이면 null.
export type PartCompat = { status: PartStatus; messages: string[] } | null

export type PlanCompatibility = CompatibilityScope & {
  state: CompatibilityState
  result: CompatibilityResult | null
  guide: CompatibilityGuide
  // 최종 구성(applyPlan 결과) 순서의 부품별 상태
  byIndex: PartCompat[]
  // 비호환 판정을 받은 교체 제품의 카탈로그 상품 ID
  badReplacedIds: string[]
}

/** 기본 플랜과 보드 교체안의 요약은 상세 보고서와 같은 판정을 사용한다. */
export function compatibilityAssessment(compat: PlanCompatibility) {
  return compat.guide.summary
}

// 검사 요청의 성공과 실제 장착 가능 여부를 구분한다. 검사할 교체품이 없는 기존 PC의 진단은 유지한다.
export function planReviewStatus(compat: PlanCompatibility, plan: UpgradePlan) {
  switch (compat.state.status) {
    case 'loading': return 'checking'
    case 'error': return 'failed'
    case 'idle': return plan.items.some(item => item.choice) ? 'unverified' : 'ready'
    case 'done': return compat.state.result.status === 'INCOMPATIBLE' ? 'blocked' : 'ready'
  }
}

export const REVIEW_MESSAGE = {
  checking: '교체할 부품의 호환성을 확인하고 있어요',
  failed: '호환성 검사에 실패해 성능 판정을 보류했어요',
  unverified: '호환성을 확인할 부품 정보가 필요해요',
}

// 서버의 ram[i]는 실제 요청에 보낸 RAM 순서다. 단일 부품도 요청에 포함한 행만 연결한다.
function requestedFieldIndexes(drafts: PartDraft[]): (field: string) => number[] {
  const request = buildCompatibilityRequest(drafts)
  const singles = new Map(Object.entries(SINGLE_FIELDS).map(([field, type]) => {
    const rows = drafts.filter((draft) => draft.type === type && getPartStatus(draft) !== 'empty')
    const id = request?.[field as 'cpuProductId' | 'motherboardProductId' | 'gpuProductId' | 'psuProductId' | 'caseProductId']
    return [field, id && rows.length === 1 && rows[0].quantity === 1 ? [drafts.indexOf(rows[0])] : []] as const
  }))
  const rams = request?.ram.length ? ramDraftsForCheck(drafts) : []
  return (field) => {
    if (singles.has(field)) return singles.get(field)!
    if (field === 'ram') return rams.map((draft) => drafts.indexOf(draft))
    const index = /^ram\[(\d+)\]/.exec(field)?.[1]
    return index !== undefined && rams[Number(index)] ? [drafts.indexOf(rams[Number(index)])] : []
  }
}

// 로컬 검증은 서버 요청에서 제외한 행에도 적용한다. 수량 오류 RAM은 해당 행만 가리킨다.
function localCheckIndexes(check: CompatibilityCheck, drafts: PartDraft[]): number[] {
  if (check.code.startsWith('RAM_QUANTITY_')) {
    const key = check.code.slice('RAM_QUANTITY_'.length)
    return drafts.flatMap((draft, index) => draft.key === key ? [index] : [])
  }
  return check.affectedFields.flatMap((field) => {
    const type = SINGLE_FIELDS[field] ?? (field === 'ram' ? 'RAM' : null)
    return type ? drafts.flatMap((draft, index) => draft.type === type && getPartStatus(draft) !== 'empty' ? [index] : []) : []
  })
}

/** 요청에 포함한 행의 서버 결과와 요청에서 제외한 행의 로컬 검증을 구분해 표시한다. */
export function summarizePlanCompatibility(drafts: PartDraft[], plan: UpgradePlan, state: CompatibilityState): PlanCompatibility {
  return summarizeReplacementCompatibility(drafts, plan.items.flatMap((item) => item.choice ? [item.choice.id] : []), state)
}

export function summarizeReplacementCompatibility(drafts: PartDraft[], replacementIds: string[], state: CompatibilityState): PlanCompatibility {
  const result = state.status === 'done' ? state.result : null
  const fieldIndexes = requestedFieldIndexes(drafts)
  const localChecks = new Map(localCompatibilityChecks(drafts).map((check) => [check.code, check]))

  const checksByIndex = drafts.map((): CompatibilityCheck[] => [])
  for (const check of result?.checks ?? []) {
    const local = localChecks.get(check.code)
    const indexes = local ? localCheckIndexes(local, drafts) : check.affectedFields.flatMap(fieldIndexes)
    for (const index of new Set(indexes)) checksByIndex[index].push(check)
  }

  const scope = compatibilityScope(drafts)
  const checked = drafts.map(draft => checkedTypes.includes(draft.type) && getPartStatus(draft) !== 'empty')
  const unchecked = checked.some((active, index) => active && !checksByIndex[index].length)
  const guide = buildCompatibilityGuide(state, scope, unchecked)
  const byIndex: PartCompat[] = drafts.map((draft, index) => {
    if (!checked[index]) return null
    if (!draft.catalogProductId) return { status: 'UNCHECKED', messages: [] }
    if (!result) return null
    const messages = new Set<string>()
    let worst: CheckDisplayStatus | null = null
    for (const check of checksByIndex[index]) {
      const status = guide.displayStatus(check)
      if (!worst || RANK[status] > RANK[worst]) worst = status
      if (status !== 'COMPATIBLE') messages.add(check.message)
    }
    return { status: worst ?? 'UNCHECKED', messages: [...messages] }
  })
  const replaced = new Set(replacementIds)
  const badReplacedIds = [...new Set(drafts.filter((draft, index) => draft.catalogProductId && replaced.has(draft.catalogProductId)
    && byIndex[index]?.status === 'INCOMPATIBLE').map((draft) => draft.catalogProductId!))]
  return { ...scope, state, result, guide, byIndex, badReplacedIds }
}

export function usePlanCompatibility(finalParts: PartInput[], plan: UpgradePlan, enabled = true): PlanCompatibility {
  const drafts: PartDraft[] = finalParts.map((part, index) => ({ ...part, key: `${part.type}-${index}`, edited: false, persisted: false }))
  const state = useCompatibility(drafts, enabled, { delayMs: 0, reuseSuccess: true })
  return summarizePlanCompatibility(drafts, plan, state)
}
