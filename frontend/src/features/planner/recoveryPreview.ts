import type { PartInput } from '../pc-scan/types.ts'
import { diagnoseTier } from './gameDiagnosis.ts'
import { GAME_REQUIREMENTS } from './gameRequirements.ts'
import { assessPerformance, workloadIndicator } from './planPerformance.ts'
import { goalIsReady, isBudgetInRange, isUpgradeGoal, TARGET_FPS_OPTIONS, type UpgradeGoal } from './plannerGoal.ts'
import type { UpgradeProducts } from './recommendationProducts.ts'
import {
  applyOverrides, applyPlan, buildUpgradeOptions, planSelection, planTargets,
  type PricedProduct, type UpgradeOptions, type UpgradePartKind, type UpgradePlan,
} from './upgradeRecommendation.ts'

type Change = 'BUDGET' | 'GOAL' | 'ESTIMATES'
export type RecoveryPreview = {
  goal: UpgradeGoal
  totalKrw: number
  products: string[]
  comparison?: { label: string; before: string; after: string }
  priceKinds: PricedProduct['priceKind'][]
} & ({ kind: Change } | { kind: 'GPU'; product: PricedProduct })

type PreviewInput = {
  parts: PartInput[]
  goal: UpgradeGoal
  products: UpgradeProducts
  selected: UpgradePartKind[]
  options: UpgradeOptions
  selectedPlan?: UpgradePlan
  includeEstimates: boolean
  excludedIds: string[]
}

// 선택지 한 칸씩 가까운 순서로 비교한다. 같은 거리에서는 게임 해상도를 유지한다.
function lowerGoals(goal: UpgradeGoal) {
  const changes: { distance: number; goal: UpgradeGoal }[] = []
  function lower<K extends 'targetFps' | 'resolution' | 'videoResolution' | 'workload'>(key: K, values: UpgradeGoal[K][]) {
    const start = values.indexOf(goal[key])
    for (let distance = 1; distance <= start; distance++) {
      changes.push({ distance, goal: { ...goal, [key]: values[start - distance] } })
    }
  }
  if (goal.purpose === 'GAME') {
    lower('targetFps', TARGET_FPS_OPTIONS)
    lower('resolution', ['FHD', 'QHD', '4K'])
  } else if (goal.purpose === 'CREATION') {
    if (goal.programs.includes('Premiere Pro')) lower('videoResolution', ['FHD', '4K', '8K'])
    if (goal.programs.includes('DaVinci Resolve')) lower('workload', ['LIGHT', 'MEDIUM', 'HEAVY'])
  }
  return changes.sort((a, b) => a.distance - b.distance)
}

function verified(input: PreviewInput, goal: UpgradeGoal, plan: UpgradePlan) {
  const finalParts = applyPlan(input.parts, plan)
  if (plan.totalKrw > goal.budgetWon || assessPerformance(finalParts, goal).tone !== 'good') return null
  const choices = plan.items.flatMap(item => item.choice ? [item.choice] : [])
  const result = { goal, totalKrw: plan.totalKrw, priceKinds: choices.map(p => p.priceKind), products: choices.map(p => p.name) }
  // 사양을 모두 채우면서 기존 플랜의 더 빠른 부품이 빠질 수 있다. 같은 작업 조건에서만 수치를 비교한다.
  const selected = input.selectedPlan ?? input.options.plans.BALANCED
  if (goal.purpose !== 'CREATION' && goal.purpose !== 'DEVELOPMENT') return result
  if (goal.videoResolution !== input.goal.videoResolution || goal.workload !== input.goal.workload ||
    !selected.items.some(item => item.choice && !choices.some(product => product.id === item.choice?.id))) return result
  const cpuChanged = plan.items.some(item => item.kind === 'CPU' && item.choice)
  const before = workloadIndicator(applyPlan(input.parts, selected), goal, cpuChanged)
  const after = workloadIndicator(finalParts, goal, cpuChanged)
  if (!before?.known || !after?.known || before.value === after.value) return result
  return { ...result, comparison: { label: `${goal.programs[0]} · ${after.title}`, before: before.value, after: after.value } }
}

/** 조건 하나를 바꿔 실제 추천 안을 계산하고 최종 구성이 목표를 충족할 때만 제안한다. */
export function previewRecovery(input: PreviewInput): RecoveryPreview[] {
  const { parts, goal, products, selected, options, includeEstimates, excludedIds } = input
  const current = options.plans.BALANCED
  if (!isUpgradeGoal(goal) || !goalIsReady(goal) || current.custom) return []

  const original = planTargets(parts, goal)
  const gpu = current.items.find(item => item.kind === 'GPU')
  // 부품 사양 누락과 달리 FPS 경계는 목표를 낮추거나 측정 자료가 있는 GPU로 바꾸면 확인될 수 있다.
  const uncertainFrames = goal.purpose === 'GAME' && !!original.GPU?.uncertain?.length
  if (!current.items.some(item => item.target.needed && item.meets !== true) &&
      (!uncertainFrames || current.gameVerdict === 'PASS')) return []
  if (options.hasUnknownTargets && !uncertainFrames) return []
  // 목표를 낮추면 확실한 미달에서 FPS 경계로 바뀔 수 있다. 권장 사양은 원래 FPS 판정과 독립적으로 확인한다.
  const requirementsMet = goal.purpose === 'GAME' && goal.games.every(name => Object.hasOwn(GAME_REQUIREMENTS, name) &&
    diagnoseTier(parts, GAME_REQUIREMENTS[name].recommended).verdict === 'PASS')

  // 상대 점수가 더 높은 제품에 해당 해상도의 FPS 자료가 없을 수 있다. 같은 예산의 직접 선택을 먼저 확인한다.
  const graphics = options.candidates.GPU ?? []
  if (gpu && gpu.meets !== true && selected.includes('GPU')) {
    const remaining = goal.budgetWon - current.totalKrw + (gpu.choice?.priceKrw ?? 0)
    const product = graphics.find(p => p.meetsTarget && p.priceKrw <= remaining && !excludedIds.includes(p.id))
    if (product) {
      const result = verified(input, goal, applyOverrides(current, { GPU: product.id }, options))
      if (result) return [{ kind: 'GPU', product, ...result }]
    }
  }

  const results: RecoveryPreview[] = []
  function check(kind: Change, next: UpgradeGoal) {
    const targets = kind === 'GOAL' ? planTargets(parts, next) : original
    const { selected: kinds, satisfied } = planSelection(targets)
    // 기존 PC의 판정이 불명확해도 새 목표가 모두 확인되거나 FPS만 남는 경우에는 최종 조합을 다시 검사한다.
    const unknown = Object.values(targets).some(target => target.applicable !== false && target.needed === null)
    if (unknown && !(requirementsMet && targets.GPU?.uncertain?.length)) return
    if (satisfied) {
      if (kind === 'GOAL' && assessPerformance(parts, next).tone === 'good') {
        results.push({ kind, goal: next, totalKrw: 0, products: [], priceKinds: [] })
      }
      return
    }
    // 미조회 부품이 필요하거나 한 종류라도 예산 내 상품이 없으면 조합 계산을 생략한다.
    if (kinds.some(key => !selected.includes(key) || !products[key] ||
      (targets[key]?.needed && !products[key].some(p => p.priceKrw <= next.budgetWon)))) return
    const plan = buildUpgradeOptions({ parts, targets, kinds, productsByKind: products, excludedIds,
      budgetWon: next.budgetWon, cpuMetric: next.purpose === 'GAME' ? 'GAME' : 'WORK',
      includeEstimates: includeEstimates || kind === 'ESTIMATES' }).plans.BALANCED
    const result = verified(input, next, plan)
    if (!result || (kind === 'ESTIMATES' && !result.priceKinds.includes('ESTIMATE'))) return
    if (kind === 'BUDGET' && plan.totalKrw !== next.budgetWon) return
    results.push({ kind, ...result })
  }

  if (!includeEstimates && selected.some(key => options.reviews[key]?.estimatesHeld)) check('ESTIMATES', goal)
  // FPS만 미확인이면 현재 추천보다 점수가 높고 FPS가 확인된 다음 GPU 가격을 한 번만 검사한다.
  const score = gpu?.choice?.score ?? 0
  const nextGpu = uncertainFrames && requirementsMet && graphics.find(p => p.meetsTarget && p.priceKrw > goal.budgetWon && p.score > score)?.priceKrw
  for (const budgetWon of new Set([current.fullFixKrw, nextGpu, options.plans.BEST.totalKrw])) {
    if (!isBudgetInRange(budgetWon) || budgetWon <= goal.budgetWon) continue
    check('BUDGET', { ...goal, budgetWon })
    if (results.some(result => result.kind === 'BUDGET')) break
  }
  if (!results.length) {
    for (const change of lowerGoals(goal)) {
      check('GOAL', change.goal)
      if (results.length) break
    }
  } else if (results.length === 1 && results[0].kind === 'BUDGET') {
    // 한 단계만 낮춰 현재 구성을 유지할 수 있다면 지출을 늘리는 안과 나란히 비교한다.
    const free = lowerGoals(goal).find(change => change.distance === 1 &&
      planSelection(planTargets(parts, change.goal)).satisfied && assessPerformance(parts, change.goal).tone === 'good')
    if (free) results.unshift({ kind: 'GOAL', goal: free.goal, totalKrw: 0, products: [], priceKinds: [] })
  }
  return results
}
