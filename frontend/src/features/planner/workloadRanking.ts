import { findPartModel } from './benchmarkComparison.ts'
import { GPU_BLENDER_DATASET } from './gpuBlenderScores.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { exportExponents } from './premiereEstimate.ts'
import { PROGRAM_PROFILES } from './workloadData.ts'
import { compileEstimate } from './workloadEstimate.ts'

export const METRIC_LABEL = {
  CPU_RENDER: 'CPU 렌더 점수', GPU_RENDER: 'GPU 렌더 점수', GPU_RELATIVE: 'GPU 상대 점수',
  COMPILE: '예상 컴파일 처리량', VRAM: 'VRAM 용량',
}

export type WorkloadMetric = {
  basis: keyof typeof METRIC_LABEL
  // 예상 처리량의 로그 변화량에 곱한다. Blender는 두 장치 중 빠른 쪽을 한 번만 반영한다.
  renderWeight: number
  weight: number
}

/** 프로그램별로 한 번만 반영한다. Premiere의 보조 VIDEO 표시를 별도 작업으로 세지 않는다. */
export function workloadMetrics(goal: UpgradeGoal): Record<'CPU' | 'GPU', WorkloadMetric> {
  const profiles = Object.values(PROGRAM_PROFILES).filter(profile => goal.programs.includes(profile.name))
  const share = 1 / Math.max(1, profiles.length)
  let render = 0, cpu = 0, gpu = 0
  for (const { estimates } of profiles) {
    if (estimates.includes('BLENDER_RENDER')) render += share
    else if (estimates.includes('PREMIERE')) {
      // 내보내기 시간은 CPU·GPU 점수의 거듭제곱에 반비례한다.
      const { cpuExponent, gpuExponent } = exportExponents(goal.videoResolution)
      cpu += share * cpuExponent
      gpu += share * gpuExponent
    } else if (estimates.includes('VIDEO')) {
      // Resolve는 시간 모델이 없어 진단 화면의 두 상대 지표를 같은 비중으로 비교한다.
      cpu += share / 2
      gpu += share / 2
    } else if (estimates.includes('COMPILE')) cpu += share
  }
  return {
    CPU: { basis: goal.purpose === 'DEVELOPMENT' ? 'COMPILE' : 'CPU_RENDER', renderWeight: render, weight: cpu },
    GPU: { basis: render ? 'GPU_RENDER' : gpu ? 'GPU_RELATIVE' : 'VRAM', renderWeight: render, weight: gpu },
  }
}

export function gpuRenderScore(name: string): number | null {
  const model = findPartModel(name, GPU_BLENDER_DATASET)
  return model ? GPU_BLENDER_DATASET.scores[model] ?? null : null
}

export function metricScore(metric: WorkloadMetric | undefined, raw: number | null,
  render: number | null, vramGiB: number | null): number | null {
  switch (metric?.basis) {
    case 'GPU_RENDER': return render
    case 'VRAM': return vramGiB
    case 'COMPILE': {
      const estimate = compileEstimate(raw)
      return estimate ? 1 / estimate.seconds : null
    }
    default: return raw
  }
}

/** Blender와 영상 작업을 같이 고르면 한 GPU에 서로 다른 두 점수가 필요하다. */
export function needsVideoScore(metric?: WorkloadMetric): boolean {
  return metric?.basis === 'GPU_RENDER' && metric.weight > 0
}
