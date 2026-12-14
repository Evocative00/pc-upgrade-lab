import type { PartInput } from '../pc-scan/types.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { applyPlan, type PlanOption, type UpgradePlan } from './upgradeRecommendation.ts'
import { comparisonMetrics, type ComparisonMetric } from './planComparison.ts'
import { assessPerformance, type PlanPerformance } from './planPerformance.ts'

export type PlanPreview = {
  key: string
  plan: UpgradePlan
  finalParts: PartInput[]
  performance: PlanPerformance
  metrics: ComparisonMetric[]
}
export type PlanPreviews = Record<PlanOption, PlanPreview>

// 게임 전체 판정은 한 화질이라도 통과하면 충족이다. 현재 보고 있는 화질의 결과와 구분한다.
export function performanceAtMetric(performance: PlanPerformance, metric?: ComparisonMetric) {
  return performance.tone === 'good' && metric?.game && metric.verdict !== 'MEETS'
    ? { ...performance, title: '다른 화질에서 충족 예상' } : performance
}

// 사용자가 안을 전환하거나 부품을 바꿔도 비교할 화질·작업은 바뀌지 않는다.
function initialMetric({ plan, metrics }: PlanPreview) {
  const first = metrics[0]
  if (!first) return
  if (first.game) {
    return metrics.findLast(row => row.game === first.game && row.verdict === 'MEETS') ?? first
  }
  const changes = plan.items.filter(item => item.choice)
  const preferred = changes.length === 1 && changes[0].kind === 'RAM' ? 'RAM'
    : changes.length === 1 && changes[0].target.metric?.basis === 'VRAM' ? 'VRAM'
      : changes.some(item => item.kind === 'CPU') ? 'COMPILE' : undefined
  return metrics.find(row => row.kind === preferred) ?? first
}

/** 같은 조합은 한 번만 계산한다. 사용자 지정 전의 기본 추천안이 비교 기준을 정한다. */
export function planPreviews(parts: PartInput[], goal: UpgradeGoal, original: UpgradePlan,
  displayed: Record<PlanOption, UpgradePlan>) {
  const cache = new Map<string, PlanPreview>()
  function preview(plan: UpgradePlan): PlanPreview {
    const key = JSON.stringify(plan.items.map(item => [item.kind, item.choice?.id ?? null]))
    const existing = cache.get(key)
    if (existing) return { ...existing, plan }
    const finalParts = applyPlan(parts, plan)
    const result = { key, plan, finalParts, performance: assessPerformance(finalParts, goal),
      metrics: comparisonMetrics(parts, finalParts, goal) }
    cache.set(key, result)
    return result
  }
  const previews = {
    VALUE: preview(displayed.VALUE), BALANCED: preview(displayed.BALANCED), BEST: preview(displayed.BEST),
  }
  return { previews, initial: initialMetric(preview(original)) }
}
