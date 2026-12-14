import type { PartInput } from '../pc-scan/types.ts'
import { isSpecificHardwareModel } from './benchmarkComparison.ts'
import { cpuCeiling, estimateGameFrames, type FrameEstimate } from './frameEstimate.ts'
import { diagnoseTier, type Verdict } from './gameDiagnosis.ts'
import { GAME_FRAME_PROFILES, type FrameResolution } from './gameFrameData.ts'
import { GAME_REQUIREMENTS } from './gameRequirements.ts'

export type FrameGoal = { games: string[]; resolution: FrameResolution; targetFps: number }
export type FrameCpuStatus = 'ESTIMATED' | 'MISSING_CPU_DATA' | 'MISSING_GPU_DATA'

// 공식 비교 결과는 변경하지 않는다. 구체적인 권장 모델이 추가되면 그 기준을 우선한다.
function frameCpuPreset(name: string) {
  const models = GAME_REQUIREMENTS[name].recommended.cpu
  if (!models.length || models.some(isSpecificHardwareModel)) return
  const presets = GAME_FRAME_PROFILES[name]?.presets
  if (presets?.length === 1 && presets[0].cpuGoal === 'FRAME_ESTIMATE') return presets[0]
}

export function combineVerdicts(checks: Verdict[]): Verdict {
  return checks.includes('FAIL') ? 'FAIL' : checks.length && checks.every((check) => check === 'PASS') ? 'PASS' : 'UNKNOWN'
}

// 화질 선택이 없으므로 한 단계라도 도달하면 통과한다. 범위 밖·경계는 확정하지 않는다.
function anyPreset(values: FrameEstimate['target'][]): Verdict {
  if (values.includes('MEETS')) return 'PASS'
  return values.length && values.every((value) => value === 'BELOW') ? 'FAIL' : 'UNKNOWN'
}

export function gameGoalChecks(parts: PartInput[], goal: FrameGoal) {
  const checks: Record<'CPU' | 'GPU' | 'RAM', Verdict[]> = { CPU: [], GPU: [], RAM: [] }
  const cpuLimited: string[] = []
  const frameCpu = new Set<FrameCpuStatus>()
  let needsInput = false
  const frameVerdicts: Verdict[] = []
  const uncertain: string[] = []
  const estimates: FrameEstimate[] = []
  for (const name of goal.games) {
    if (!Object.hasOwn(GAME_REQUIREMENTS, name)) {
      needsInput = true
      frameVerdicts.push('UNKNOWN')
      continue
    }
    const tier = diagnoseTier(parts, GAME_REQUIREMENTS[name].recommended)
    const gpuBelow = tier.checks.some(check => check.label === 'GPU' && check.verdict === 'FAIL')
    const frames = estimateGameFrames(parts, name, goal.resolution, goal.targetFps)
    estimates.push(...frames)
    const cpu = anyPreset(frames.map(frame => frame.cpuTarget ?? null))
    const preset = frameCpuPreset(name)
    const useFrameCpu = preset && frames[0]?.cpuRange && frames[0].cpuTarget != null
    for (const check of tier.checks) {
      if (check.label === 'CPU' && check.verdict === 'UNKNOWN' && preset) {
        // GPU의 해상도별 측정값이 없어서 생긴 보류를 CPU 교체로 해결하지 않는다.
        frameCpu.add(useFrameCpu ? 'ESTIMATED' : cpuCeiling(parts, preset) === null ? 'MISSING_CPU_DATA' : 'MISSING_GPU_DATA')
        checks.CPU.push(cpu)
        continue
      }
      // 모델별 VRAM 기준을 대조할 수 없어도 같은 GPU의 성능 미달이 확인됐다면 교체 후보로 재검사한다.
      if (check.verdict === 'UNKNOWN' && !(check.label === 'VRAM' && gpuBelow)) needsInput = true
      const kind = check.label === 'VRAM' ? 'GPU' : check.label
      if (kind === 'CPU' || kind === 'GPU' || kind === 'RAM') checks[kind].push(check.verdict)
    }

    const frameVerdict = anyPreset(frames.map(frame => frame.target))
    frameVerdicts.push(frameVerdict)
    if (!frames.length || frameVerdict === 'PASS') continue
    // GPU가 미달이어도 CPU가 경계에 있으면 GPU 교체 후 목표 조정이 필요할 수 있다.
    if (frameVerdict === 'UNKNOWN' || (useFrameCpu && cpu === 'UNKNOWN')) uncertain.push(name)
    if (cpu === 'FAIL') cpuLimited.push(name)
    if (!useFrameCpu && frames.some((frame) => frame.cpuTarget != null)) checks.CPU.push(cpu)
    checks.GPU.push(anyPreset(frames.map((frame) => frame.gpuTarget === undefined ? frame.target : frame.gpuTarget)))
  }
  const frameCpuStatus = (['MISSING_CPU_DATA', 'MISSING_GPU_DATA', 'ESTIMATED'] as const).find(status => frameCpu.has(status))
  const CPU = combineVerdicts(checks.CPU)
  const GPU = combineVerdicts(checks.GPU)
  const RAM = combineVerdicts(checks.RAM)
  const frameVerdict = combineVerdicts(frameVerdicts)
  // RAM 용량은 FPS 추정과 독립적이다. 후보 비교와 최종 진단에서 같은 기준을 사용한다.
  const graphicsVerdict = combineVerdicts([CPU, GPU, frameVerdict])
  return {
    CPU, GPU, RAM, frameVerdict, graphicsVerdict, verdict: combineVerdicts([graphicsVerdict, RAM]),
    cpuLimited, frameCpuStatus, uncertain, estimates,
    // 부족한 사양은 교체로 해결할 수 있지만, 모델이나 용량이 미확인이면 FPS만으로 교체를 결정할 수 없다.
    canReviewFrames: !needsInput && frameCpuStatus !== 'MISSING_CPU_DATA',
  }
}

// 동일 게임·해상도·화질을 순서대로 비교한다. 한쪽 경계만 있는 값으로 하락을 단정하지 않는다.
export function losesFrames(before: FrameEstimate[], after: FrameEstimate[]): boolean {
  return before.some((value, i) => {
    const next = after[i]
    if (!next) return false
    if (value.target === 'MEETS' && (next.target === 'BELOW' || next.target === 'BORDERLINE')) return true
    return value.status === 'ESTIMATED' && next.status === 'ESTIMATED' &&
      next.low !== null && value.low !== null && next.high !== null && value.high !== null &&
      next.low < value.low && next.high < value.high
  })
}
