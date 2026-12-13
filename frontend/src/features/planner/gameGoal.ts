import type { PartInput } from '../pc-scan/types.ts'
import { estimateGameFrames, type FrameEstimate } from './frameEstimate.ts'
import { diagnoseTier, type Verdict } from './gameDiagnosis.ts'
import type { FrameResolution } from './gameFrameData.ts'
import { GAME_REQUIREMENTS } from './gameRequirements.ts'

export type FrameGoal = { games: string[]; resolution: FrameResolution; targetFps: number }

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
  const uncertain: string[] = []
  const estimates: FrameEstimate[] = []
  for (const name of goal.games) {
    if (!Object.hasOwn(GAME_REQUIREMENTS, name)) continue
    const tier = diagnoseTier(parts, GAME_REQUIREMENTS[name].recommended)
    for (const check of tier.checks) {
      const kind = check.label === 'VRAM' ? 'GPU' : check.label
      if (kind === 'CPU' || kind === 'GPU' || kind === 'RAM') checks[kind].push(check.verdict)
    }

    const frames = estimateGameFrames(parts, name, goal.resolution, goal.targetFps)
    estimates.push(...frames)
    if (!frames.length || frames.some((frame) => frame.target === 'MEETS')) continue
    if (anyPreset(frames.map((frame) => frame.target)) === 'UNKNOWN') uncertain.push(name)
    const cpu = anyPreset(frames.map((frame) => frame.cpuTarget ?? null))
    if (cpu === 'FAIL') cpuLimited.push(name)
    if (frames.some((frame) => frame.cpuTarget != null)) checks.CPU.push(cpu)
    checks.GPU.push(anyPreset(frames.map((frame) => frame.gpuTarget === undefined ? frame.target : frame.gpuTarget)))
  }
  return {
    CPU: combineVerdicts(checks.CPU), GPU: combineVerdicts(checks.GPU), RAM: combineVerdicts(checks.RAM),
    cpuLimited, uncertain, estimates,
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
