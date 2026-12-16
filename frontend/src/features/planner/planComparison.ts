import type { PartInput } from '../pc-scan/types.ts'
import { estimateGameFrames, frameText, type FrameEstimate } from './frameEstimate.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { RESOLUTION_TEXT } from './resolutionText.ts'
import type { EstimateKind } from './workloadData.ts'
import { diagnoseProgram } from './workloadEstimate.ts'

type WorkMetric = Exclude<EstimateKind, 'PREMIERE'> | 'PREMIERE_EXPORT' | 'PREMIERE_PLAYBACK' | 'RAM' | 'VRAM'
type Interval = { low: number; high: number }

export type ComparisonMetric = {
  key: string
  label: string
  detail?: string
  before: string
  after: string
  verdict: FrameEstimate['target']
  cpuLimited?: boolean
  beforeFrame?: FrameEstimate
  afterFrame?: FrameEstimate
  seconds?: { before: Interval; after: Interval }
  beforeDetail?: string
  game?: string
  program?: string
  kind?: WorkMetric
}

function closedInterval(range?: Interval | FrameEstimate): range is Interval {
  return range?.low != null && range.high !== null && Number.isFinite(range.high)
    && range.low >= 0 && range.low <= range.high && range.high > 0
}

/** 한쪽만 추정했거나 단위가 섞인 작업은 숫자를 역산하지 않고 기존 설명으로 비교한다. */
export function comparisonScale(metric: ComparisonMetric, targetFps: number) {
  const before = metric.beforeFrame ?? metric.seconds?.before
  const after = metric.afterFrame ?? metric.seconds?.after
  if (!closedInterval(before) || !closedInterval(after)) return
  const target = metric.game && targetFps > 0 && Number.isFinite(targetFps) ? targetFps : null
  const max = Math.max(before.high, after.high, target ?? 0)
  // 목표선이 오른쪽 끝에 붙지 않도록 프레임 축은 여유를 두고 10 FPS 단위로 맞춘다.
  return { before, after, target, limit: target ? Math.ceil(max * 1.1 / 10) * 10 : max }
}

function frameMetrics(parts: PartInput[], after: PartInput[], goal: UpgradeGoal): ComparisonMetric[] {
  const { resolution, targetFps } = goal
  return [...new Set(goal.games)].flatMap(game => {
    const upgraded = estimateGameFrames(after, game, resolution, targetFps)
    return estimateGameFrames(parts, game, resolution, targetFps).map((current, index) => {
      const next = upgraded[index]
      // 발로란트의 1440p 기준점만 프리셋 이름과 실제 측정 설정이 다르다.
      const separateQuality = game === '발로란트' && resolution === 'QHD'
      const quality = separateQuality ? '중간 설정 기준' : current.preset.label.replace(/\s*\(.*\)$/, '')
      const detail = separateQuality ? undefined : current.preset.label.match(/\((.+)\)$/)?.[1]
      return {
        key: `fps:${game}:${resolution}:${index}`, game, label: `${game} · ${RESOLUTION_TEXT[resolution]} · ${quality}`, detail,
        before: frameText(current), after: frameText(next), verdict: next.target, cpuLimited: next.cpuLimited,
        beforeFrame: current, afterFrame: next,
      }
    })
  })
}

function workMetrics(parts: PartInput[], after: PartInput[], goal: UpgradeGoal): ComparisonMetric[] {
  const metrics: ComparisonMetric[] = []
  const capacities = new Map<string, ComparisonMetric>()
  for (const program of new Set(goal.programs)) {
    const current = diagnoseProgram(program, parts, goal.workload, goal.videoResolution)
    const next = diagnoseProgram(program, after, goal.workload, goal.videoResolution)
    if (!current || !next) continue

    // diagnoseProgram은 Premiere 내보내기와 재생을 추정 가능 여부와 무관하게 두 행으로 반환한다.
    const kinds = current.profile.estimates.flatMap<WorkMetric>(kind =>
      kind === 'PREMIERE' ? ['PREMIERE_EXPORT', 'PREMIERE_PLAYBACK'] : [kind])
    current.estimates.forEach((estimate, index) => {
      const kind = kinds[index]
      const upgraded = next.estimates[index]
      metrics.push({
        key: `work:${program}:${kind}`, program, kind, label: `${program} · ${estimate.title}`,
        before: estimate.value, after: upgraded.value, verdict: null,
        beforeDetail: estimate.detail, detail: upgraded.detail,
        seconds: estimate.seconds && upgraded.seconds ? { before: estimate.seconds, after: upgraded.seconds } : undefined,
      })
    })

    // 같은 PC의 용량은 한 번만 보여 주고, 진단에서 구분한 미확인·모델명 추정 표기를 유지한다.
    current.target.checks.forEach(({ item, actual }, index) => {
      if (item !== 'RAM' && item !== 'VRAM') return
      capacities.set(item, {
        key: item, kind: item, label: item === 'RAM' ? '메모리 (RAM)' : '그래픽 메모리 (VRAM)',
        before: actual, after: next.target.checks[index].actual, verdict: null,
      })
    })
  }
  return [...metrics, ...capacities.values()]
}

/** 같은 목표의 모든 플랜은 같은 순서와 키를 쓴다. 교체한 부품이나 목표 달성 여부로 비교 기준을 바꾸지 않는다. */
export function comparisonMetrics(parts: PartInput[], after: PartInput[], goal: UpgradeGoal): ComparisonMetric[] {
  if (goal.purpose === 'GAME') return frameMetrics(parts, after, goal)
  if (goal.purpose === 'CREATION' || goal.purpose === 'DEVELOPMENT') return workMetrics(parts, after, goal)
  return []
}
