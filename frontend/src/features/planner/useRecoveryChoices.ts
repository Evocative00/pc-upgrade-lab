import { useMemo } from 'react'
import { applyPlan } from './upgradeRecommendation.ts'
import { assessPerformance } from './planPerformance.ts'
import { recoveryAdvice } from './recoveryAdvice.ts'
import { previewRecovery } from './recoveryPreview.ts'
import type { RecoveryProps } from './RecommendationRecovery.tsx'

// 제안을 보여 주는 동안에는 사용자의 선택과 예산을 그대로 둔다.
export function useRecoveryChoices({ state, parts, goal, excludedIds, overrides, compareMore }: RecoveryProps,
  board: boolean, deferAdvice = false) {
  const { plan, options, selected, targets, load } = state
  const direct = Object.keys(overrides).length > 0
  const hasCandidates = selected.some(kind => options?.candidates[kind]?.length)
  const advice = !deferAdvice && plan && options && !direct
    ? recoveryAdvice(targets, options, plan, goal, board, compareMore) : null
  // 기존 플랜에 예산 안에서 통과하는 조합이 있으면 조건을 바꾸지 않아도 된다.
  const displayed = state.displayedPlans ?? options?.plans
  const alternative = useMemo(() => advice?.preview && displayed && plan
    ? [displayed.BALANCED, displayed.VALUE, displayed.BEST].find(other =>
      other.option !== plan.option && other.totalKrw <= goal.budgetWon && other.totalKrw > 0 &&
      assessPerformance(applyPlan(parts, other), goal).tone === 'good')
    : undefined, [advice?.preview, displayed, plan, parts, goal])
  const canPreview = !!advice?.preview && !alternative
  const previews = useMemo(() => canPreview && options && plan && load.status === 'ready'
    ? previewRecovery({ parts, goal, products: load.products, selected, options, selectedPlan: plan, excludedIds })
    : [], [canPreview, options, plan, load, parts, goal, selected, excludedIds])
  const reset = direct && (!hasCandidates || !plan?.custom)
  // 현재 플랜에 교체 제품이 있으면 화면을 증액 제안으로 덮지 않는다.
  const budget = hasCandidates && !plan?.items.some(item => item.choice)
    ? previews.find(item => item.kind === 'BUDGET') : undefined
  const remaining = previews.filter(item => item !== budget)
  // 이미 교체안이 있을 때만 두 대안을 함께 올린다. 교체안이 없으면 증액은 본문에서 안내한다.
  const keep = remaining.find(item => item.kind === 'GOAL' && item.totalKrw === 0)
  const increase = remaining.find(item => item.kind === 'BUDGET')
  const pair = keep && increase && remaining.length === 2 ? { keep, increase } : null
  return { reset, advice, alternative, budget, remaining, pair, replacesCustom: !!displayed?.BALANCED.custom }
}
export type RecoveryChoices = ReturnType<typeof useRecoveryChoices>
