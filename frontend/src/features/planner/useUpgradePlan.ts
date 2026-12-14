import { useEffect, useMemo, useState } from 'react'
import { catalogClient } from '../catalog/catalogClient.ts'
import type { PartInput } from '../pc-scan/types.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import {
  applyOverrides, buildUpgradeOptions, planSelection, planTargets,
  type KindTarget, type PlanOption, type PlanOverrides, type PricedProduct, type UpgradeOptions, type UpgradePartKind,
  type UpgradePlan,
} from './upgradeRecommendation.ts'
import { loadRecommendationCatalog, type CatalogCounts } from './recommendationProducts.ts'

type Products = Partial<Record<UpgradePartKind, PricedProduct[]>>
export type OtherPlanOverrides = Partial<Record<PlanOption, PlanOverrides>>
export type ProductLoad = { status: 'loading' } | { status: 'error'; message: string }
  | { status: 'satisfied' }
  | { status: 'ready'; products: Products; counts: Partial<Record<UpgradePartKind, CatalogCounts>> }

export type UpgradePlanState = {
  load: ProductLoad
  targets: Partial<Record<UpgradePartKind, KindTarget>>
  // 진단에서 부족한 부품. 추가 비교에서는 선택한 작업의 속도에 영향을 주는 부품만 검토한다.
  selected: UpgradePartKind[]
  options: UpgradeOptions | null
  // 순위와 조건 변경 제안에는 원본 options.plans를 쓰고, 비교와 전환에는 직접 선택을 반영한다.
  displayedPlans?: Record<PlanOption, UpgradePlan>
  plan: UpgradePlan | null
  retry: () => void
}

const EMPTY_CATALOG: ProductLoad = { status: 'ready', products: {}, counts: {} }

function useProducts(kindKey: string): { load: ProductLoad; retry: () => void } {
  const [request, setRequest] = useState({ kindKey, attempt: 0 })
  // 조건 화면을 다녀오거나 재조회하면 지난 가격으로 새 검사를 시작하지 않는다.
  if (request.kindKey !== kindKey) setRequest({ kindKey, attempt: request.attempt + 1 })
  const [load, setLoad] = useState<{ attempt: number; value: ProductLoad }>({ attempt: -1, value: { status: 'loading' } })
  useEffect(() => {
    if (!kindKey) return
    const kinds = kindKey.split(',') as UpgradePartKind[]
    const controller = new AbortController()
    // 개발 모드에서 즉시 정리되는 첫 효과의 중복 요청을 막는다.
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      loadRecommendationCatalog(catalogClient, controller.signal, kinds)
        .then((catalog) => {
          if (!controller.signal.aborted) setLoad({ attempt: request.attempt, value: { status: 'ready', ...catalog } })
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return
          setLoad({ attempt: request.attempt, value: { status: 'error', message: error instanceof Error ? error.message : '알 수 없는 오류' } })
        })
    })
    return () => controller.abort()
  }, [kindKey, request.attempt])
  return { load: request.kindKey === kindKey && load.attempt === request.attempt ? load.value : { status: 'loading' },
    retry: () => setRequest((value) => ({ ...value, attempt: value.attempt + 1 })) }
}

/** 상품과 조건이 같으면 안을 전환해도 세 가지 추천 조합을 다시 계산하지 않는다. */
export function useUpgradePlan({ parts, goal, option, overrides, otherOverrides, excludedIds, enabled, compareMore, includeEstimates }: {
  parts: PartInput[]
  goal: UpgradeGoal
  option: PlanOption
  overrides: PlanOverrides
  otherOverrides?: OtherPlanOverrides
  excludedIds: string[]
  enabled: boolean
  compareMore?: boolean
  includeEstimates?: boolean
}): UpgradePlanState {
  const { targets, selected, satisfied } = useMemo(() => {
    const targets = planTargets(parts, goal)
    return { targets, ...planSelection(targets) }
  }, [parts, goal])
  const keep = satisfied && !compareMore
  const { load: catalog, retry } = useProducts(enabled && !keep ? selected.join(',') : '')
  // 입력 확인만 필요한 경우 조회할 품목 없이도 현재 구성과 안내를 표시한다.
  const load = enabled && !keep && !selected.length ? EMPTY_CATALOG : catalog
  const options = useMemo(() => load.status === 'ready' ? buildUpgradeOptions({
    parts, productsByKind: load.products, counts: load.counts, kinds: selected, targets, includeEstimates,
    budgetWon: goal.budgetWon, cpuMetric: goal.purpose === 'GAME' ? 'GAME' : 'WORK', excludedIds }) : null,
  [parts, load, selected, targets, goal.budgetWon, goal.purpose, excludedIds, includeEstimates])
  const displayedPlans = useMemo(() => {
    if (!options) return
    const display = (key: PlanOption) => applyOverrides(options.plans[key],
      key === option ? overrides : otherOverrides?.[key] ?? {}, options)
    return { VALUE: display('VALUE'), BALANCED: display('BALANCED'), BEST: display('BEST') }
  }, [options, option, overrides, otherOverrides])
  const plan = displayedPlans?.[option] ?? null
  return { load: keep ? { status: 'satisfied' } : load, targets, selected, options, displayedPlans, plan, retry }
}
