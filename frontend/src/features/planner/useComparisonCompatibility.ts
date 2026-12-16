import { usePlanCompatibility, type PlanCompatibility } from './planCompatibility.ts'
import type { PlanPreviews } from './planPreviews.ts'
import { PLAN_OPTIONS, type PlanOption } from './upgradeRecommendation.ts'

/** 표시 중인 교체 상품으로 묶는다. 플랜의 이름·직접 편집 여부는 각자 유지한다. */
export function comparisonGroups(previews: PlanPreviews): PlanOption[][] {
  const groups = new Map<string, PlanOption[]>()
  for (const option of PLAN_OPTIONS) {
    const { key } = previews[option]
    const members = groups.get(key)
    if (members) members.push(option)
    else groups.set(key, [option])
  }
  return [...groups.values()]
}

export function useComparisonCompatibility(previews: PlanPreviews, option: PlanOption, open: boolean): Record<PlanOption, PlanCompatibility> {
  const groups = comparisonGroups(previews)
  // 선택을 바꿔도 같은 구성의 검사를 담당하는 훅이 바뀌지 않아 진행 중 요청과 완료 결과가 이어진다.
  const active = new Set(groups.filter(group => open || group.includes(option)).map(group => group[0]))
  const { VALUE, BALANCED, BEST } = previews
  const results = {
    VALUE: usePlanCompatibility(VALUE.finalParts, VALUE.plan, active.has('VALUE')),
    BALANCED: usePlanCompatibility(BALANCED.finalParts, BALANCED.plan, active.has('BALANCED')),
    BEST: usePlanCompatibility(BEST.finalParts, BEST.plan, active.has('BEST')),
  }
  for (const [owner, ...others] of groups) {
    for (const other of others) results[other] = results[owner]
  }
  return results
}
