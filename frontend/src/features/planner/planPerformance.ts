import type { PartInput } from '../pc-scan/types.ts'
import { diagnoseTier, type Verdict } from './gameDiagnosis.ts'
import { combineVerdicts, gameGoalChecks } from './gameGoal.ts'
import { GAME_REQUIREMENTS } from './gameRequirements.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { diagnoseProgram } from './workloadEstimate.ts'

export type PlanPerformance = {
  tone: 'good' | 'caution' | 'danger' | 'neutral'
  title: string
  detail: string
}

type Assessment = { verdict: Verdict | 'UNSUPPORTED'; detail: string; frameCpu?: boolean }

/** 비교 카드와 조건 변경 안내에서 같은 작업의 수치를 보여 준다. */
export function workloadIndicator(parts: PartInput[], goal: UpgradeGoal, cpuChanged: boolean) {
  const program = goal.programs[0]
  if (!program || (goal.purpose !== 'CREATION' && goal.purpose !== 'DEVELOPMENT')) return
  const diagnosis = diagnoseProgram(program, parts, goal.workload, goal.videoResolution)
  if (!diagnosis) return
  // Android Studio와 Docker는 동시 실행 수를 먼저 보여 주지만 CPU 교체 효과는 컴파일 시간에 나타난다.
  const compile = diagnosis.profile.estimates.indexOf('COMPILE')
  return diagnosis.estimates[compile >= 0 && cpuChanged ? compile : 0]
}

function unsupported(name: string): Assessment {
  return { verdict: 'UNSUPPORTED', detail: `${name} · 진단 자료 없음` }
}

function issues(checks: { label: string; verdict: Verdict }[]): string[] {
  const labels = (verdict: Verdict) => checks.filter(check => check.verdict === verdict).map(check => check.label).join('·')
  const failed = labels('FAIL')
  const unknown = labels('UNKNOWN')
  return [failed && `${failed} 부족`, unknown && `${unknown} 확인 필요`].filter(Boolean)
}

function assessGame(name: string, parts: PartInput[], goal: UpgradeGoal): Assessment {
  if (!Object.hasOwn(GAME_REQUIREMENTS, name)) return unsupported(name)
  const { resolution, targetFps } = goal
  const result = gameGoalChecks(parts, { games: [name], resolution, targetFps })
  // 같은 화질에서 목표 프레임에 도달하는지 확인한다. 추정값이 없으면 통과로 간주하지 않는다.
  const frames = result.estimates
  const fps = frames.some(frame => frame.target === 'MEETS') ? 'PASS'
    : frames.length && frames.every(frame => frame.target === 'BELOW') ? 'FAIL' : 'UNKNOWN'
  const verdict = combineVerdicts([result.CPU, result.GPU, result.RAM, fps])
  const frameCpu = result.frameCpuStatus === 'ESTIMATED'
  if (verdict === 'PASS') return { verdict, detail: name, frameCpu }

  // 종합 판정에서 GPU로 묶이는 VRAM과 프레임 제한의 원인을 구분한다.
  const reasons = issues(diagnoseTier(parts, GAME_REQUIREMENTS[name].recommended).checks
    .filter(check => !frameCpu || check.label !== 'CPU'))
  if (fps === 'FAIL') reasons.push(`${result.cpuLimited.length ? 'CPU 한계로 ' : ''}${targetFps} FPS 미달`)
  if (fps === 'UNKNOWN') reasons.push(frames.some(frame => frame.target === 'BORDERLINE')
    ? `${targetFps} FPS 경계` : '목표 FPS 확인 불가')
  return { verdict, detail: `${name} · ${reasons.join(', ')}` }
}

function assessProgram(name: string, parts: PartInput[], goal: UpgradeGoal): Assessment {
  const diagnosis = diagnoseProgram(name, parts, goal.workload, goal.videoResolution)
  if (!diagnosis?.target.checks.length) return unsupported(name)
  const { target, estimates } = diagnosis
  const checks = target.checks.map(({ item, verdict }) => ({ label: item, verdict }))
  const reason = target.verdict === 'PASS'
    ? `${checks.map(check => check.label).join('·')} 기준 충족`
    : issues(checks).join(', ')
  // 사양 통과와 실제 재생 품질·작업 시간 추정은 별개다.
  const playback = estimates.find((item) => item.playback === 'PROXY' || item.playback === 'OCCASIONAL')
  const missing = estimates.filter((item) => !item.known).map((item) => item.title.replace(/\s*\(.*\)$/, ''))
  const note = playback ? `재생 시 ${playback.value}` : missing.length ? `${missing.join('·')} 추정 불가` : ''
  return { verdict: target.verdict, detail: [name, reason, note].filter(Boolean).join(' · ') }
}

/** 교체 전의 부족 항목이나 후보별 점수를 사용하지 않고, 화면에 보이는 구성 전체를 다시 진단한다. */
export function assessPerformance(parts: PartInput[], goal: UpgradeGoal): PlanPerformance {
  const results = goal.purpose === 'GAME' ? goal.games.map(name => assessGame(name, parts, goal))
    : goal.purpose === 'CREATION' || goal.purpose === 'DEVELOPMENT'
      ? goal.programs.map(name => assessProgram(name, parts, goal)) : goal.programs.map(unsupported)
  const failed = results.filter(result => result.verdict === 'FAIL')
  const unknown = results.filter(result => result.verdict === 'UNKNOWN' || result.verdict === 'UNSUPPORTED')
  const details = (items: Assessment[]) => items.map(result => result.detail).join(' / ')
  if (!results.length || results.every(result => result.verdict === 'UNSUPPORTED')) {
    return { tone: 'neutral', title: '성능 비교만 가능',
      detail: details(results) || '선택한 용도의 목표를 판정할 진단 자료가 없습니다.' }
  }
  if (failed.length) return { tone: 'danger', title: failed.length < results.length ? '일부 목표 미달' : '목표 미달 예상',
    detail: details([...failed, ...unknown]) }
  if (unknown.length) return { tone: 'caution', title: '추가 확인 필요', detail: details(unknown) }
  const estimated = results.filter(result => result.frameCpu)
  const cpuLabel = results.length === 1 ? 'CPU' : `${estimated.map(item => item.detail).join(', ')} CPU`
  const detail = goal.purpose !== 'GAME' ? details(results)
    : estimated.length
      ? `${goal.games.join(', ')} · ${goal.resolution} ${goal.targetFps} FPS 충족 예상 · ${cpuLabel}는 프레임 기준 추정`
      : `${goal.games.join(', ')} · 권장 사양과 ${goal.resolution} ${goal.targetFps} FPS 충족 예상`
  return { tone: 'good', title: goal.purpose === 'GAME' ? '목표 충족 예상' : '사양 기준 충족', detail }
}
