import type { PartInput } from '../pc-scan/types.ts'
import { findDatasetModel, findPartModel, normalizeHardwareModel } from './benchmarkComparison.ts'
import { CPU_BLENDER_DATASET } from './cpuBlenderScores.ts'
import { CPU_GAMING_DATASET } from './cpuGamingScores.ts'
import {
  FRAME_SOURCES, GAME_FRAME_PROFILES, type FramePoint, type FramePreset, type FrameResolution, type FrameSourceKind,
} from './gameFrameData.ts'
import { GPU_RELATIVE_DATASET, GPU_RESOLUTION_SCALE } from './gpuRelativeScores.ts'
import { comparePartScore } from './partScores.ts'
import { primaryGpu } from './primaryGpu.ts'

/**
 * 기준점(공식 단계 또는 측정값)과 GPU 상대 성능으로 예상 프레임을 계산한다.
 * 예상 fps = 기준 fps × (내 GPU의 목표 해상도 성능 ÷ 기준 GPU의 기준점 해상도 성능)
 * 해상도별 성능 = 1080p 상대값 × 해상도 비율(Tom's Hardware 같은 표의 1440p·4K ÷ 1080p 프레임).
 * CPU 영향이 큰 게임은 측정 최댓값을 내 CPU 성능으로 환산한 상한을 둔다. 모두 추정치다.
 */
export type FrameEstimate = {
  preset: FramePreset
  resolution: FrameResolution
  status: 'ESTIMATED' | 'OUT_OF_RANGE' | 'UNKNOWN'
  // 예상 범위. OUT_OF_RANGE이면 한쪽 경계만 있다(예: 135fps 이상).
  low: number | null
  high: number | null
  target: 'MEETS' | 'BORDERLINE' | 'BELOW' | null
  // 같은 추정에서 CPU 상한과 GPU 자체의 범위를 분리해 교체할 부품을 판단한다.
  cpuTarget?: FrameEstimate['target']
  cpuRange?: { low: number; high: number }
  gpuTarget?: FrameEstimate['target']
  // 목표 프레임에 필요한 GPU 성능 배율(현재 GPU 대비). CPU 상한에 걸리면 GPU만 바꿔서는 부족할 수 있다.
  requiredGpuMultiplier: number | null
  cpuLimited: boolean
  sourceIds: string[]
  reason: string
  cpuNote: string | null
}

// 기준점과 성능 차이가 이 범위를 넘으면 비례 가정이 약해 정확한 값 대신 한쪽 경계만 보여 준다.
const MIN_FACTOR = 0.4
const MAX_FACTOR = 2.5
// 출처 종류별 기본 오차. 기준점과 다른 해상도로 환산하면 더 넓힌다.
const SPREAD: Record<FrameSourceKind, number> = { OFFICIAL: 0.1, REVIEW: 0.15, COMMUNITY: 0.15, RETAILER: 0.2, VENDOR: 0.25 }
const CROSS_RESOLUTION_SPREAD = 0.1
// RTX 4090·5080·5090급(GTX 1060 6GB = 100 기준 600 이상). 이 GPU의 1080p 측정값은 CPU 한계에 가깝다.
const TOP_GPU_RELATIVE = 600
const CPU_RATIO_FLOOR = 0.3
const RESOLUTION_LABEL: Record<FrameResolution, string> = { FHD: '1080p', QHD: '1440p', '4K': '4K' }

function performanceAt(name: string, resolution: FrameResolution): number | null {
  const relative = GPU_RELATIVE_DATASET.scores[name]
  const scale = resolution === 'FHD' ? 1
    : (resolution === 'QHD' ? GPU_RESOLUTION_SCALE[name]?.qhd : GPU_RESOLUTION_SCALE[name]?.uhd) ?? null
  return relative && scale ? relative * scale : null
}

// factor: 예상 fps 배율(GPU 차이 × 해상도 환산), gpuFactor: 같은 해상도에서의 순수 GPU 성능 차이(범위 검사용)
type Anchor = { point: FramePoint; model: string; factor: number; gpuFactor: number }

function cpuScore(model: string | undefined): number | null {
  if (!model) return null
  const name = findPartModel(model, CPU_BLENDER_DATASET)
  return name ? CPU_BLENDER_DATASET.scores[name] ?? null : null
}

// 게임 점수표는 데스크톱 모델 확인에만 쓴다. 메모리 접미사를 제거한 유사 모델이나 복수 CPU는 제외한다.
function desktopCpuScore(parts: PartInput[]): number | null {
  const cpus = parts.filter(part => part.type === 'CPU')
  if (cpus.length !== 1 || cpus[0].quantity !== 1) return null
  const name = cpus[0].displayName
  const gaming = findPartModel(name, CPU_GAMING_DATASET)
  const blender = findPartModel(name, CPU_BLENDER_DATASET)
  if (!gaming || !blender || normalizeHardwareModel(name) !== normalizeHardwareModel(gaming) ||
    normalizeHardwareModel(name) !== normalizeHardwareModel(blender)) return null
  return CPU_BLENDER_DATASET.scores[blender]
}

// 최상위 GPU의 1080p 측정값을 내 CPU 성능 비율로 낮춘 값. CPU 한계는 해상도와 관계없어 모든 해상도에 같은 상한을 쓴다.
// Blender 멀티코어 점수로 환산하므로 게임의 단일 코어 성능과는 차이가 있다.
export function cpuCeiling(parts: PartInput[], preset: FramePreset): number | null {
  if (!preset.cpuLimited) return null
  const strict = preset.cpuGoal === 'FRAME_ESTIMATE'
  const myScore = strict ? desktopCpuScore(parts)
    : Math.max(0, ...parts.filter(part => part.type === 'CPU').map(part => cpuScore(part.displayName) ?? 0))
  if (!myScore) return null
  // 최상위 GPU로 잰 값만 CPU 한계로 본다. 중급 GPU 측정값은 GPU가 한계라 CPU 상한으로 쓰면 너무 낮다.
  const ceilings = preset.points.filter((point) => point.resolution === 'FHD').filter((point) => {
    const model = findDatasetModel(point.gpu, GPU_RELATIVE_DATASET)
    return model !== null && (GPU_RELATIVE_DATASET.scores[model] ?? 0) >= TOP_GPU_RELATIVE
  }).map((point) => {
    const reference = cpuScore(point.cpu)
    if (!reference) return null
    const ratio = myScore / reference
    // 표시용 하한으로 끌어올린 값을 CPU 자체의 목표 달성 근거로 쓰지 않는다.
    if (strict && ratio < CPU_RATIO_FLOOR) return null
    return point.fps * Math.min(1, Math.max(CPU_RATIO_FLOOR, ratio))
  }).filter((value): value is number => value !== null)
  return ceilings.length ? Math.round(Math.max(...ceilings)) : null
}

function estimateSpread(points: FramePoint[], resolution: FrameResolution) {
  const crossResolution = points.some(point => point.resolution !== resolution)
  return Math.max(...points.map(point => SPREAD[FRAME_SOURCES[point.sourceId].kind]))
    + (crossResolution ? CROSS_RESOLUTION_SPREAD : 0)
}

// GPU가 바뀌면 계산에 쓰는 기준점도 달라진다. 가장 넓은 오차 범위는 CPU 후보 조회 여부에만 쓴다.
export function mayLimitWithNewGpu(parts: PartInput[], frame: FrameEstimate, targetFps: number): boolean {
  const ceiling = cpuCeiling(parts, frame.preset)
  return ceiling !== null && Math.round(ceiling * (1 - estimateSpread(frame.preset.points, frame.resolution))) < targetFps
}

export function estimateFrame(parts: PartInput[], preset: FramePreset, resolution: FrameResolution,
  targetFps: number): FrameEstimate {
  const base = { preset, resolution, low: null, high: null, target: null, requiredGpuMultiplier: null,
    cpuLimited: false, cpuNote: null }
  const gpu = primaryGpu(parts)
  if (!gpu) return { ...base, status: 'UNKNOWN', sourceIds: [], reason: '내 GPU 모델을 먼저 입력해 주세요.' }
  const name = findPartModel(gpu.displayName, GPU_RELATIVE_DATASET)
  if (!name) return { ...base, status: 'UNKNOWN', sourceIds: [], reason: '내 GPU의 성능 자료가 없습니다.' }
  const gpuPerformance = performanceAt(name, resolution)
  if (!gpuPerformance) {
    return { ...base, status: 'UNKNOWN', sourceIds: [],
      reason: `내 GPU(${name})는 ${RESOLUTION_LABEL[resolution]} 측정 자료가 없어 이 해상도의 프레임을 추정할 수 없습니다.` }
  }
  const best = { name, performance: gpuPerformance }

  // 같은 해상도의 기준점을 우선 쓰고, 없으면 다른 해상도 기준점을 해상도 비율로 환산한다.
  const usable = (points: FramePoint[]): Anchor[] => points.map((point) => {
    const model = findDatasetModel(point.gpu, GPU_RELATIVE_DATASET)
    const performance = model ? performanceAt(model, point.resolution) : null
    const mineAtPoint = performanceAt(best.name, point.resolution)
    return model && performance && mineAtPoint
      ? { point, model, factor: best.performance / performance, gpuFactor: mineAtPoint / performance } : null
  }).filter((anchor): anchor is Anchor => anchor !== null)
  // 같은 해상도·비례 범위 안의 기준점 → 다른 해상도·범위 안의 기준점 → 범위 밖이라도 가장 가까운 기준점 순으로 쓴다.
  const inRange = (anchor: Anchor) => anchor.gpuFactor >= MIN_FACTOR && anchor.gpuFactor <= MAX_FACTOR
  const all = usable(preset.points)
  const sameResolution = all.filter((anchor) => anchor.point.resolution === resolution)
  const anchors = sameResolution.some(inRange) ? sameResolution.filter(inRange)
    : all.some(inRange) ? all.filter(inRange) : sameResolution.length ? sameResolution : all
  if (anchors.length === 0) {
    return { ...base, status: 'UNKNOWN', sourceIds: [], reason: '기준점 GPU의 성능 자료가 없어 프레임을 추정할 수 없습니다.' }
  }
  // 공식 단계는 예시 중 가장 낮은 GPU를, 측정값은 내 GPU와 성능이 가장 가까운 두 기준점을 쓴다.
  const chosen = preset.mode === 'OFFICIAL_TIER'
    ? [anchors.reduce((low, anchor) => anchor.gpuFactor > low.gpuFactor ? anchor : low)]
    : [...anchors].sort((a, b) => Math.abs(Math.log(a.gpuFactor)) - Math.abs(Math.log(b.gpuFactor))).slice(0, 2)
  const crossResolution = chosen.some((anchor) => anchor.point.resolution !== resolution)
  const spread = estimateSpread(chosen.map(anchor => anchor.point), resolution)
  const sourceIds = [...new Set(chosen.map((anchor) => anchor.point.sourceId))]
  const nearest = chosen[0]
  const anchorText = chosen.map((anchor) => `${anchor.model} ${RESOLUTION_LABEL[anchor.point.resolution]} ${anchor.point.fps}fps`).join(', ')

  let cpuNote: string | null = null
  if (preset.cpu) {
    const cpu = comparePartScore('CPU', parts, preset.cpu)
    cpuNote = cpu.status === 'ABOVE_BASELINE' ? null : cpu.status === 'BELOW_BASELINE'
      ? `CPU가 이 단계의 공식 CPU(${cpu.baselineModel})보다 낮아 실제 프레임이 더 낮을 수 있습니다.`
      : '이 단계의 공식 CPU와 비교할 수 없어 CPU 병목 여부는 확인하지 못했습니다.'
  }
  const ceiling = cpuCeiling(parts, preset)
  const classify = (low: number, high: number) => low >= targetFps ? 'MEETS' : high < targetFps ? 'BELOW' : 'BORDERLINE'
  const cpuRange = ceiling === null ? undefined : { low: Math.round(ceiling * (1 - spread)), high: ceiling }
  const cpuTarget = cpuRange ? classify(cpuRange.low, cpuRange.high) : null
  if (preset.cpuLimited && ceiling === null) cpuNote = '내 CPU 성능 자료가 없어 CPU 한계는 반영하지 못했습니다.'

  // GPU가 충분해도 이 게임의 CPU 근거가 없으면 전체 FPS 충족으로 표시하지 않는다.
  function withCpu(frame: FrameEstimate): FrameEstimate {
    if (preset.cpuGoal !== 'FRAME_ESTIMATE') return frame
    if (!cpuRange) return { ...frame, status: 'UNKNOWN', low: null, high: null,
      target: frame.gpuTarget === 'BELOW' ? 'BELOW' : null,
      reason: '단일 데스크톱 CPU의 모델과 성능을 추정 범위 안에서 확인할 수 없습니다.' }
    return { ...frame, cpuRange }
  }

  if (nearest.gpuFactor > MAX_FACTOR || nearest.gpuFactor < MIN_FACTOR) {
    const above = nearest.gpuFactor > MAX_FACTOR
    // 경계값도 해상도 환산을 반영한다: 기준 fps × (경계 GPU 배율) × (해상도 비율)
    const resolutionRatio = nearest.factor / nearest.gpuFactor
    const bound = Math.round(nearest.point.fps * resolutionRatio * (above ? MAX_FACTOR * (1 - spread) : MIN_FACTOR * (1 + spread)))
    const gpuTarget = above ? (bound >= targetFps ? 'MEETS' : null) : bound < targetFps ? 'BELOW' : null
    const low = above ? (ceiling !== null ? Math.min(bound, Math.round(ceiling * (1 - spread))) : bound) : null
    const limited = ceiling !== null && (above ? ceiling * (1 - spread) < bound : ceiling < bound)
    const high = above ? (limited ? ceiling : null) : Math.min(bound, ceiling ?? bound)
    return withCpu({ ...base, status: 'OUT_OF_RANGE', low, high, sourceIds, cpuNote, gpuTarget, cpuTarget,
      cpuLimited: limited,
      target: low !== null && low >= targetFps ? 'MEETS' : high !== null && high < targetFps ? 'BELOW' : null,
      reason: `기준점(${anchorText})과 GPU 성능 차이가 ${nearest.gpuFactor.toFixed(1)}배라 GPU의 ${above ? '하한' : '상한'}만 추정합니다.`
        + (limited ? ` CPU 상한 약 ${ceiling}fps를 함께 반영했습니다.` : '') })
  }

  const mid = chosen.reduce((sum, anchor) => sum + anchor.point.fps * anchor.factor, 0) / chosen.length
  let low = Math.round(mid * (1 - spread))
  let high = Math.round(mid * (1 + spread))
  const gpuTarget = classify(low, high)
  const limited = ceiling !== null && high > ceiling
  if (limited) {
    high = ceiling
    low = Math.min(low, Math.round(ceiling * (1 - spread)))
    cpuNote = `CPU 성능 기준 약 ${ceiling}fps 근처에서 프레임이 제한될 수 있습니다(CPU 점수로 환산한 추정).`
  }
  if (preset.cpuGoal === 'FRAME_ESTIMATE' && cpuRange) low = Math.min(low, cpuRange.low)
  const target = classify(low, high)
  return withCpu({ ...base, status: 'ESTIMATED', low, high, target, cpuTarget, gpuTarget, cpuLimited: limited, sourceIds, cpuNote,
    requiredGpuMultiplier: gpuTarget === 'BELOW' ? targetFps / mid : null,
    reason: `기준점(${anchorText})과 GPU 성능 비율로 계산한 추정치입니다${crossResolution ? '(해상도 환산 포함)' : ''}.` })
}

export function estimateGameFrames(parts: PartInput[], game: string, resolution: FrameResolution,
  targetFps: number): FrameEstimate[] {
  const profile = Object.hasOwn(GAME_FRAME_PROFILES, game) ? GAME_FRAME_PROFILES[game] : undefined
  return (profile?.presets ?? []).map((preset) => estimateFrame(parts, preset, resolution, targetFps))
}

export function supportsFrameEstimate(game: string): boolean {
  return Object.hasOwn(GAME_FRAME_PROFILES, game)
}

// 화면 표기: 범위면 '약 24~37fps', 한쪽 경계만 있으면 '135fps 이상'·'12fps 미만'.
export function frameText(estimate: FrameEstimate): string {
  if (estimate.low !== null && estimate.high !== null) return `약 ${estimate.low}~${estimate.high}fps`
  if (estimate.low !== null) return `${estimate.low}fps 이상`
  if (estimate.high !== null) return `${estimate.high}fps 미만`
  return '추정 불가'
}

export const SOURCE_KIND_LABEL: Record<FrameSourceKind, string> = {
  OFFICIAL: '게임사 공식', REVIEW: '리뷰 실측', COMMUNITY: '커뮤니티 실측', RETAILER: '판매점 자료', VENDOR: '제조사 홍보 수치',
}
