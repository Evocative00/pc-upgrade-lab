import type { PartInput } from '../pc-scan/types.ts'
import { resolveVram } from '../pc/gpuVram.ts'
import { findDatasetModel, findPartModel } from './benchmarkComparison.ts'
import { CPU_BLENDER_DATASET } from './cpuBlenderScores.ts'
import { GPU_BLENDER_DATASET } from './gpuBlenderScores.ts'
import { GPU_RELATIVE_DATASET } from './gpuRelativeScores.ts'
import type { VideoResolution, Workload } from './plannerGoal.ts'
import { estimatePremiere, EXPORT_CLIP_SECONDS, exportText, hasQuickSync, PLAYBACK_TEXT, type PlaybackLevel } from './premiereEstimate.ts'
import { primaryGpu } from './primaryGpu.ts'
import { RESOLUTION_TEXT } from './resolutionText.ts'
import {
  BLENDER_RENDER_ANCHOR, COMPILE_ANCHORS, CONTAINER_ASSUMPTION, EMULATOR_ASSUMPTION, PROGRAM_PROFILES,
  type ProgramProfile, type Requirement,
} from './workloadData.ts'

/**
 * 영상 편집·개발 프로그램의 공식 사양 확인과 예상 수치. 예상 수치는 공개 벤치마크 기준점을 내 부품 점수 비율로 환산한
 * 추정치이며, 화면에 오차 범위와 출처를 함께 보여 준다.
 */
export type Verdict = 'PASS' | 'FAIL' | 'UNKNOWN'
export type RequirementCheck = { level: string; item: string; required: string; actual: string; verdict: Verdict }
type RequirementLevel = { level: string; verdict: Verdict; checks: RequirementCheck[] }
export type WorkloadEstimate = {
  title: string
  value: string
  detail: string
  known: boolean
  playback?: PlaybackLevel | null
  // 동일 작업의 소요 시간을 하나의 범위로 표시할 때만 제공한다. CPU·GPU별 렌더 시간은 따로 유지한다.
  seconds?: { low: number; high: number }
}
export type ProgramDiagnosis = {
  profile: ProgramProfile
  levels: RequirementLevel[]
  target: RequirementLevel
  estimates: WorkloadEstimate[]
}

const GIB = 1024 ** 3

function selectedLevel(profile: ProgramProfile, workload: Workload, videoResolution: VideoResolution) {
  return profile.byResolution?.[videoResolution] ?? profile.comfortable?.[workload]
}

/** 진단과 추천이 공유하는 작업 기준. 항목별로 선택한 조건을 우선하고 최소 사양은 항상 지킨다. */
export function selectedRequirement(profile: ProgramProfile, workload: Workload, videoResolution: VideoResolution): Requirement {
  const selected = selectedLevel(profile, workload, videoResolution)
  const result: Requirement = {}
  for (const key of ['ramGiB', 'vramGiB', 'cores'] as const) {
    const minimum = profile.minimum[key]
    const value = selected?.[key] ?? profile.recommended[key] ?? minimum
    if (value !== undefined) result[key] = Math.max(minimum ?? value, value)
  }
  return result
}

type PcFacts = {
  ramGiB: number | null
  vramGiB: number | null
  vramInferred: boolean
  cores: number | null
  threads: number | null
  cpuModel: string | null
  cpuScore: number | null
  gpuModel: string | null
  gpuRenderScore: number | null
  gpuRelative: number | null
  cpuName: string | null
}

function totalRamGiB(parts: PartInput[]): number | null {
  let bytes = 0
  for (const part of parts) {
    if (part.type !== 'RAM' || !part.displayName.trim()) continue
    const capacity = part.specs.capacityBytes
    if (!Number.isSafeInteger(part.quantity) || part.quantity < 1 || part.quantity > 64 ||
      typeof capacity !== 'number' || !Number.isSafeInteger(capacity) || capacity <= 0) return null
    // 일부 모듈만 확인했거나 안전한 정수 범위를 벗어나면 총량과 동시 실행 수를 단정하지 않는다.
    bytes += capacity * part.quantity
    if (!Number.isSafeInteger(bytes)) return null
  }
  return bytes > 0 ? bytes / GIB : null
}

export function pcFacts(parts: PartInput[]): PcFacts {
  const ramGiB = totalRamGiB(parts)

  const gpu = primaryGpu(parts)
  // 사용자가 고른 VRAM → 이름에 적힌 VRAM → 선택지가 하나뿐인 모델의 VRAM(gpuVram.ts)
  const vram = gpu ? resolveVram(gpu) : null

  const cpu = parts.find((part) => part.type === 'CPU' && part.displayName.trim())
  const cores = typeof cpu?.specs.cores === 'number' && Number.isSafeInteger(cpu.specs.cores) && cpu.specs.cores > 0 ? cpu.specs.cores : null
  const threads = typeof cpu?.specs.logicalProcessors === 'number' && Number.isSafeInteger(cpu.specs.logicalProcessors) && cpu.specs.logicalProcessors > 0
    ? cpu.specs.logicalProcessors : null
  const cpuModel = cpu ? findPartModel(cpu.displayName, CPU_BLENDER_DATASET) : null
  const gpuModel = gpu ? findPartModel(gpu.displayName, GPU_BLENDER_DATASET) : null
  const relativeModel = gpu ? findPartModel(gpu.displayName, GPU_RELATIVE_DATASET) : null
  return {
    ramGiB, vramGiB: vram?.gib ?? null, vramInferred: vram?.source === 'NAME' || vram?.source === 'MODEL', cores, threads,
    cpuModel, cpuScore: cpuModel ? CPU_BLENDER_DATASET.scores[cpuModel] ?? null : null,
    gpuModel, gpuRenderScore: gpuModel ? GPU_BLENDER_DATASET.scores[gpuModel] ?? null : null,
    gpuRelative: relativeModel ? GPU_RELATIVE_DATASET.scores[relativeModel] ?? null : null,
    cpuName: cpu?.displayName ?? null,
  }
}

function checkLevel(level: string, requirement: Requirement, facts: PcFacts): RequirementLevel {
  const checks: RequirementCheck[] = []
  const add = (item: string, required: number | undefined, actual: number | null, unit: string, suffix = '') => {
    if (required === undefined) return
    checks.push({ level, item, required: `${required}${unit} 이상`,
      actual: actual === null ? '미확인' : `${Math.round(actual * 10) / 10}${unit}${suffix}`,
      verdict: actual === null ? 'UNKNOWN' : actual >= required ? 'PASS' : 'FAIL' })
  }
  add('RAM', requirement.ramGiB, facts.ramGiB, 'GB')
  add('VRAM', requirement.vramGiB, facts.vramGiB, 'GB', facts.vramInferred ? ' (모델명 기준)' : '')
  add('CPU 코어', requirement.cores, facts.cores, '개')
  const verdict: Verdict = checks.some((check) => check.verdict === 'FAIL') ? 'FAIL'
    : checks.length && checks.every((check) => check.verdict === 'PASS') ? 'PASS' : 'UNKNOWN'
  return { level, verdict, checks }
}

function cpuScoreOf(model: string): number | null {
  const name = findDatasetModel(model, CPU_BLENDER_DATASET)
  return name ? CPU_BLENDER_DATASET.scores[name] ?? null : null
}

const range = (value: number, spread: number) => [Math.round(value * (1 - spread)), Math.round(value * (1 + spread))]
const unknown = (title: string, detail: string): WorkloadEstimate => ({ title, value: '추정 불가', detail, known: false })

const blenderAnchorScore = cpuScoreOf(BLENDER_RENDER_ANCHOR.cpu)
const compileAnchors = COMPILE_ANCHORS.map((anchor) => ({ ...anchor, score: cpuScoreOf(anchor.cpu) }))
  .filter((anchor): anchor is typeof anchor & { score: number } => anchor.score !== null && anchor.score > 0)

function blenderRender(facts: PcFacts): WorkloadEstimate {
  const title = '렌더 시간 (BMW27 장면)'
  const { cpuScore, gpuRenderScore } = facts
  if (!blenderAnchorScore) return unknown(title, '기준 자료 없음')
  if (!cpuScore && !gpuRenderScore) return unknown(title, 'CPU·GPU 렌더 점수 자료 없음')
  // CPU와 GPU 점수는 같은 단위(분당 샘플 수)이므로 각 장치의 시간을 독립적으로 환산한다.
  const duration = (score: number) => {
    const [low, high] = range(BLENDER_RENDER_ANCHOR.seconds * blenderAnchorScore / score, 0.25)
    return `약 ${low}~${high}초`
  }
  const value = [gpuRenderScore && `GPU ${duration(gpuRenderScore)}`, cpuScore && `CPU ${duration(cpuScore)}`]
    .filter(Boolean).join(' · ')
  let comparison: string
  if (cpuScore && gpuRenderScore) {
    const ratio = (Math.max(cpuScore, gpuRenderScore) / Math.min(cpuScore, gpuRenderScore)).toFixed(1)
    const faster = gpuRenderScore > cpuScore ? 'GPU가 CPU보다' : 'CPU가 GPU보다'
    comparison = ratio === '1.0' ? 'CPU와 GPU의 렌더 성능이 비슷함' : `${faster} 약 ${ratio}배 빠름`
  } else {
    comparison = `${cpuScore ? 'GPU' : 'CPU'} 렌더 점수 자료 없음`
  }
  return { title, known: true, value, detail: `${comparison} · 오차 ±25%` }
}

/** 추천 순위와 화면 표시가 같은 기준점에서 환산한 반올림 전 시간을 사용한다. */
export function compileEstimate(cpuScore: number | null): { seconds: number; anchor: { cpu: string; seconds: number } } | null {
  if (cpuScore === null || !Number.isFinite(cpuScore) || cpuScore <= 0 || !compileAnchors.length) return null
  const nearest = compileAnchors.reduce((best, anchor) =>
    Math.abs(Math.log(anchor.score / cpuScore)) < Math.abs(Math.log(best.score / cpuScore)) ? anchor : best)
  const seconds = nearest.seconds * nearest.score / cpuScore
  return Number.isFinite(seconds) ? { seconds, anchor: { cpu: nearest.cpu, seconds: nearest.seconds } } : null
}

function compileTime(facts: PcFacts): WorkloadEstimate {
  const title = '컴파일 시간 (리눅스 커널 기준)'
  const estimate = compileEstimate(facts.cpuScore)
  if (!estimate) return unknown(title, facts.cpuScore ? '기준 자료 없음' : 'CPU 점수 자료 없음')
  const { anchor, seconds } = estimate
  const [low, high] = range(seconds, 0.3)
  return { title, known: true, value: `약 ${low}~${high}초`, seconds: { low, high },
    detail: `${anchor.cpu}(${anchor.seconds}초) 기준 환산 · 오차 ±30%` }
}

function emulators(facts: PcFacts): WorkloadEstimate {
  const title = '에뮬레이터 동시 실행'
  if (facts.ramGiB === null) return unknown(title, 'RAM 용량을 입력하세요')
  const count = Math.max(0, Math.floor((facts.ramGiB - EMULATOR_ASSUMPTION.studioGiB) / EMULATOR_ASSUMPTION.emulatorGiB))
  return { title, known: true, value: count ? `약 ${count}개` : '여유 없음',
    detail: `1개당 ${EMULATOR_ASSUMPTION.emulatorGiB}GB 기준 (Windows·Studio ${EMULATOR_ASSUMPTION.studioGiB}GB 제외)` }
}

function containers(facts: PcFacts): WorkloadEstimate {
  const title = '컨테이너·가상 머신'
  if (facts.ramGiB === null) return unknown(title, 'RAM 용량을 입력하세요')
  const dockerGiB = facts.ramGiB * CONTAINER_ASSUMPTION.dockerShare
  const light = Math.floor(dockerGiB / CONTAINER_ASSUMPTION.lightContainerGiB)
  const vms = Math.max(0, Math.floor((facts.ramGiB - CONTAINER_ASSUMPTION.hostReserveGiB) / CONTAINER_ASSUMPTION.vmGiB))
  return { title, known: true, value: `컨테이너 약 ${light}개 · VM 약 ${vms}대`,
    detail: `컨테이너 ${CONTAINER_ASSUMPTION.lightContainerGiB}GB·VM ${CONTAINER_ASSUMPTION.vmGiB}GB 가정 · Docker는 RAM 절반(${Math.round(dockerGiB)}GB) 사용`
      + (facts.threads ? ` · 논리 프로세서 ${facts.threads}개 공유` : facts.cores ? ` · 코어 ${facts.cores}개 공유` : '') }
}

// 영상 편집의 성능 수준. 팀이 정한 '4K 편집 원활' 기준 부품 대비 배율이다(공식 기준 아님).
const VIDEO_REFERENCE: Record<string, { cpu: string; gpu: string }> = {
  'Premiere Pro': { cpu: 'Core i7-12700', gpu: 'GeForce RTX 3060 12GB' },
  'DaVinci Resolve': { cpu: 'Core i5-12400', gpu: 'GeForce RTX 4070' },
}

function videoLevel(program: string, facts: PcFacts): WorkloadEstimate {
  const title = '편집 성능 (기준 부품 대비)'
  const reference = VIDEO_REFERENCE[program]
  const refCpu = cpuScoreOf(reference.cpu)
  const refGpuName = findDatasetModel(reference.gpu, GPU_RELATIVE_DATASET)
  const refGpu = refGpuName ? GPU_RELATIVE_DATASET.scores[refGpuName] : undefined
  const parts: string[] = []
  if (facts.cpuScore && refCpu) parts.push(`CPU ${(facts.cpuScore / refCpu).toFixed(2)}배`)
  if (facts.gpuRelative && refGpu) parts.push(`GPU ${(facts.gpuRelative / refGpu).toFixed(2)}배`)
  if (!parts.length) return unknown(title, 'CPU·GPU 점수 자료 없음')
  // Premiere의 H.264·HEVC 하드웨어 디코딩은 내장 그래픽이 있는 Intel CPU(Quick Sync)가 유리하다.
  const sync = program === 'Premiere Pro' ? hasQuickSync(facts.cpuName) : null
  const quickSync = sync === null ? '' : sync ? ' · Quick Sync 있음(H.264·HEVC 유리)' : ' · Quick Sync 없음(GPU로 디코딩)'
  return { title, known: true, value: parts.join(' · '),
    detail: `기준: ${reference.cpu.replace(/^Core /, '')} · ${reference.gpu.replace(/^GeForce /, '')} · ${RESOLUTION_TEXT['4K']} 편집 원활(팀 설정)${quickSync}` }
}

function premiereEstimates(facts: PcFacts, resolution: VideoResolution): WorkloadEstimate[] {
  const result = estimatePremiere(resolution, { cpuScore: facts.cpuScore, gpuRelative: facts.gpuRelative,
    vramGiB: facts.vramGiB, quickSync: hasQuickSync(facts.cpuName) })
  const label = RESOLUTION_TEXT[resolution]
  return [
    { title: `내보내기 시간 · ${label} ${EXPORT_CLIP_SECONDS / 60}분 영상 → H.264`, value: exportText(result),
      seconds: result.exportLow !== null && result.exportHigh !== null
        ? { low: result.exportLow, high: result.exportHigh } : undefined,
      detail: result.exportDetail, known: result.exportLow !== null },
    { title: `타임라인 재생 · ${label}`, value: result.playback ? PLAYBACK_TEXT[result.playback] : '추정 불가',
      detail: result.playbackDetail, known: result.playback !== null, playback: result.playback },
  ]
}

export function diagnoseProgram(program: string, parts: PartInput[], workload: Workload,
  videoResolution: VideoResolution = '4K'): ProgramDiagnosis | null {
  const profile = Object.hasOwn(PROGRAM_PROFILES, program) ? PROGRAM_PROFILES[program] : undefined
  if (!profile) return null
  const facts = pcFacts(parts)
  const selected = selectedLevel(profile, workload, videoResolution)
  const target = checkLevel(selected?.label ?? '일반 권장', selectedRequirement(profile, workload, videoResolution), facts)
  const levels = [checkLevel('공식 최소', profile.minimum, facts)]
  if (selected) levels.push(checkLevel('일반 권장', profile.recommended, facts))
  levels.push(target)
  const estimates = profile.estimates.flatMap((kind) => kind === 'PREMIERE' ? premiereEstimates(facts, videoResolution)
    : kind === 'BLENDER_RENDER' ? blenderRender(facts)
    : kind === 'COMPILE' ? compileTime(facts) : kind === 'EMULATORS' ? emulators(facts)
      : kind === 'CONTAINERS' ? containers(facts) : videoLevel(program, facts))
  return { profile, levels, target, estimates }
}
