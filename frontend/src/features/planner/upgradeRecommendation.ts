import type { CatalogIdentity } from '../catalog/productIdentity.ts'
import type { PartInput } from '../pc-scan/types.ts'
import { findDatasetModel, findPartModel, type BenchmarkDataset } from './benchmarkComparison.ts'
import { CPU_GAMING_DATASET } from './cpuGamingScores.ts'
import { estimateGameFrames, mayLimitWithNewGpu } from './frameEstimate.ts'
import { gameGoalChecks, losesFrames, type FrameCpuStatus, type FrameGoal } from './gameGoal.ts'
import type { Verdict } from './gameDiagnosis.ts'
import { resolveVram } from '../pc/gpuVram.ts'
import { primaryGpu } from './primaryGpu.ts'
import { installedMemory } from './platformMemory.ts'
import { platformMatch } from './upgradePlatform.ts'
import { noCandidateReason, startReview, type CandidateReview } from './candidateReview.ts'
import type { CatalogCounts } from './recommendationProducts.ts'
import type { FrameResolution } from './gameFrameData.ts'
import { GAME_REQUIREMENTS } from './gameRequirements.ts'
import { comparePartScore, SCORE_DATASETS } from './partScores.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { PROGRAM_PROFILES, type Requirement } from './workloadData.ts'
import { gpuRenderScore, metricScore, needsVideoScore, workloadMetrics, type WorkloadMetric } from './workloadRanking.ts'
import { pcFacts, selectedRequirement } from './workloadEstimate.ts'
import type { CatalogSpecification } from '../catalog/catalogTypes.ts'

export { cpuSocket, currentSocket, ddrGeneration } from './upgradePlatform.ts'

/**
 * 업그레이드 플랜: 목표에 부족한 부품을 한 예산 안에서 함께 바꾸고, 나머지 부품은 그대로 둔 최종 구성을 만든다. 모두 추정이다.
 * 성능 우선: 부족한 부품을 최대한 채운 뒤, 예산 안에서 성능 향상이 가장 큰 조합.
 * 예산 위주: 부족한 부품을 최대한 채우는 조합 중 가장 싼 조합.
 * 게임과 작업은 진단에서 정한 서로 다른 지표를 쓴다. RAM은 목표 용량까지만 반영한다.
 * 각 상품의 가격은 카탈로그에서 한 번 결정한다. 모든 후보를 같은 예산 안에서 비교한다.
 * 데스크톱에서 메인보드는 그대로 두므로 CPU 소켓·RAM 규격이 현재 구성과 다른 제품은 뺀다.
 */
export type RecommendPriority = 'PERFORMANCE' | 'BUDGET'
export type UpgradePartKind = 'CPU' | 'GPU' | 'RAM'
// GAME: 게임 1080p 성능, WORK: 렌더링·컴파일 같은 멀티코어 작업 성능
export type CpuMetric = 'GAME' | 'WORK'

export const PRIORITY_LABEL: Record<RecommendPriority, string> = { PERFORMANCE: '성능 우선', BUDGET: '예산 위주' }
export const UPGRADE_PART_LABEL: Record<UpgradePartKind, string> = { CPU: 'CPU', GPU: '그래픽카드', RAM: '메모리' }
export const UPGRADE_PART_KINDS: UpgradePartKind[] = ['CPU', 'GPU', 'RAM']

export const isRecommendPriority = (value: unknown): value is RecommendPriority =>
  value === 'PERFORMANCE' || value === 'BUDGET'
export const isUpgradePartKind = (value: unknown): value is UpgradePartKind =>
  value === 'CPU' || value === 'GPU' || value === 'RAM'

export type PricedProduct = {
  id: string
  name: string
  priceKrw: number
  // DB별 id와 구분한다. 화면의 제품 자료 연결용이며 점수·가격·정렬에는 사용하지 않는다.
  catalogIdentity?: CatalogIdentity
  // 장착 모델 확인용 항목은 단품과 메인보드 교체 모두에서 제외한다.
  referenceOnly?: boolean
  specification?: CatalogSpecification
  attributions?: import('../catalog/catalogTypes.ts').CatalogAttribution[]
}

// DB마다 다른 상품 ID는 표시 이름과 기존 모듈 수까지 같을 때만 사용한다.
export const compareProductNames = new Intl.Collator('ko-KR', { numeric: true }).compare

export function compareRamLayout(a: PricedProduct | null, b: PricedProduct | null, installedCount: number | null) {
  if (installedCount === null) return 0
  return Number(b?.specification?.moduleCount === installedCount) - Number(a?.specification?.moduleCount === installedCount)
}

export type ScoredProduct = PricedProduct & {
  score: number
  // Blender와 영상 편집을 같이 비교하는 GPU만 보조 상대 점수를 갖는다.
  videoScore?: number
  // 현재 부품 대비 배율. 현재 점수를 모르면 null.
  ratio: number | null
  vramGiB: number | null
  // 목표 기준을 넘는지. 목표가 없으면 null.
  meetsTarget: boolean | null
  // 이 GPU로 다시 계산하면 현재 CPU의 미달이나 FPS 경계가 드러난다.
  revealsCpuLimit?: true
  // 현 구성에서 이 부품만 교체했을 때 모든 게임의 CPU·GPU와 FPS가 함께 통과하는지.
  passesGraphics?: boolean
}

/** 부품 종류별 목표. needed: 지금 부품이 목표에 못 미치는지(모르면 null). */
export type KindTarget = {
  minScore: number | null
  minVramGiB: number | null
  needed: boolean | null
  minCores?: number | null
  frameGoal?: FrameGoal
  metric?: WorkloadMetric
  // false는 이 작업의 기준이 없는 항목이다. 사용자에게 추가 입력을 요구하지 않는다.
  applicable?: boolean
  cpuLimited?: string[]
  frameCpuStatus?: FrameCpuStatus
  // 현재 또는 GPU 교체 후의 FPS 경계를 검토한다. 이 표시만으로 교체를 확정하지 않는다.
  reviewForFps?: boolean
  uncertain?: string[]
}

export type PlanItem = {
  kind: UpgradePartKind
  currentLabel: string
  target: KindTarget
  choice: ScoredProduct | null
  // 교체(또는 유지) 후 목표 충족 여부. 목표가 없거나 모르면 null.
  meets: boolean | null
  // 유지할 때의 설명
  note: string | null
}

// 추천 안 3개: 가성비(가격 대비 향상) · 추천(예산 안 최대 향상) · 최고 성능(예산 1.5배 안 최대 향상)
export type PlanOption = 'VALUE' | 'BALANCED' | 'BEST'
export const PLAN_OPTIONS: PlanOption[] = ['VALUE', 'BALANCED', 'BEST']
export const PLAN_OPTION_LABEL: Record<PlanOption, string> = { VALUE: '가성비', BALANCED: '추천', BEST: '최고 성능' }
export const isPlanOption = (value: unknown): value is PlanOption => value === 'VALUE' || value === 'BALANCED' || value === 'BEST'

export type UpgradePlan = {
  option: PlanOption
  gameVerdict?: Verdict
  items: PlanItem[]
  totalKrw: number
  budgetWon: number
  reason: string
  // 예산 증액 재검사용 금액. 게임 통과안이 있으면 그 최저가, 아니면 부족한 부품별 최저가 합계.
  fullFixKrw: number | null
  // 사용자가 부품을 직접 바꿨는지
  custom: boolean
}

// 부품 종류별 직접 고른 카탈로그 상품 ID. KEEP이면 지금 부품을 유지한다.
export const KEEP = 'KEEP'
export type PlanOverrides = Partial<Record<UpgradePartKind, string>>
export const isPlanOverrides = (value: unknown): value is PlanOverrides =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.entries(value)
    .every(([key, id]) => isUpgradePartKind(key) && typeof id === 'string' && id.trim().length > 0 && id.length <= 128)

export type UpgradeOptions = {
  gameContext?: { parts: PartInput[]; goal: FrameGoal }
  plans: Record<PlanOption, UpgradePlan>
  // 예산 안에서 향상이 가장 큰 조합(최고 성능 안은 예산을 넘을 수 있다). 이전 '성능 우선' 호환용.
  bestWithinBudget: UpgradePlan
  // 예산 안에서 가장 싼 조합. 이전 '예산 위주' 호환용.
  cheapestWithinBudget: UpgradePlan
  // 종류별 교체 후보(가격 오름차순). '다른 제품'에서 고를 수 있다.
  candidates: Partial<Record<UpgradePartKind, ScoredProduct[]>>
  reviews: Partial<Record<UpgradePartKind, CandidateReview>>
  neededCount: number
  // 교체를 검토하지 않는 부품까지 포함해, 목표 충족 여부가 확인되지 않은 항목이 있는지
  hasUnknownTargets: boolean
  // 부족한 부품 하나라도 해결하는 가장 싼 제품 가격. 예산이 모자랄 때 안내에 쓴다.
  cheapestFixKrw: number | null
}

export type PlanInput = {
  parts: PartInput[]
  productsByKind: Partial<Record<UpgradePartKind, PricedProduct[]>>
  kinds: UpgradePartKind[]
  targets: Partial<Record<UpgradePartKind, KindTarget>>
  budgetWon: number
  cpuMetric: CpuMetric
  // 호환성 검사에서 맞지 않은 제품 등 후보에서 뺄 카탈로그 상품 ID
  excludedIds?: string[]
  counts?: Partial<Record<UpgradePartKind, CatalogCounts>>
}

// 최고 성능 안이 넘을 수 있는 예산 배율
export const BEST_BUDGET_RATIO = 1.5

// 이만큼은 빨라야 교체 의미가 있다고 본다.
const MIN_GAIN = 1.1

// 판매명 '32GB (2x16GB)'의 앞쪽 총용량.
export function ramKitGiB(name: string): number | null {
  const match = name.match(/\b(\d{1,3})\s*GB\b/i)
  const value = match ? Number(match[1]) : NaN
  return value >= 4 && value <= 256 ? value : null
}

// 판매명·Windows 이름의 VRAM 표기(16G, 12GB).
export function vramFromName(name: string): number | null {
  const match = name.match(/\b(\d{1,2})\s*G(?:B)?\b/i)
  const value = match ? Number(match[1]) : NaN
  return value >= 1 && value <= 48 ? value : null
}

function datasetFor(kind: 'CPU' | 'GPU', cpuMetric: CpuMetric): BenchmarkDataset {
  return kind === 'CPU' && cpuMetric === 'GAME' ? CPU_GAMING_DATASET : SCORE_DATASETS[kind]
}

export function productScore(kind: UpgradePartKind, name: string, cpuMetric: CpuMetric = 'WORK'): number | null {
  if (kind === 'RAM') return ramKitGiB(name)
  const dataset = datasetFor(kind, cpuMetric)
  const model = findPartModel(name, dataset)
  return model ? dataset.scores[model] ?? null : null
}

export function currentPartScore(kind: UpgradePartKind, parts: PartInput[], cpuMetric: CpuMetric = 'WORK'): number | null {
  if (kind === 'RAM') return pcFacts(parts).ramGiB
  if (kind === 'GPU') {
    const gpu = primaryGpu(parts)
    return gpu ? productScore(kind, gpu.displayName, cpuMetric) : null
  }
  const scores = parts.filter((part) => part.type === kind)
    .map((part) => productScore(kind, part.displayName, cpuMetric)).filter((score): score is number => score !== null)
  return scores.length ? Math.max(...scores) : null
}

function meetsTarget(target: KindTarget | undefined, score: number, vramGiB: number | null, product: PricedProduct): boolean | null {
  if (!target) return null
  const checks: (boolean | null)[] = []
  if (target.minScore !== null) checks.push(score >= target.minScore)
  if (target.minVramGiB !== null) checks.push(vramGiB === null ? null : vramGiB >= target.minVramGiB)
  if (target.minCores != null) {
    const cores = product.specification?.coreCount
    checks.push(typeof cores === 'number' && Number.isSafeInteger(cores) && cores > 0 ? cores >= target.minCores : null)
  }
  return checks.includes(false) ? false : checks.length && checks.every((check) => check === true) ? true : null
}

type KindCandidates = {
  list: ScoredProduct[]
  review: CandidateReview
  currentScore: number | null
  currentVideoScore: number | null
}

/** 부품별로 각 탈락 사유를 한 번만 세고, 남은 후보 중 같은 조건에서 더 나은 대안이 있는 상품을 거른다. */
function candidatesFor(kind: UpgradePartKind, input: PlanInput, facts: ReturnType<typeof pcFacts> | null): KindCandidates {
  const { parts, cpuMetric } = input
  const target = input.targets[kind]
  const metric = target?.metric
  const raw = metric && facts ? (kind === 'CPU' ? facts.cpuScore : facts.gpuRelative) : currentPartScore(kind, parts, cpuMetric)
  const currentScore = metricScore(metric, raw, facts?.gpuRenderScore ?? null, facts?.vramGiB ?? null)
  const mixed = needsVideoScore(metric)
  const currentVideoScore = mixed ? raw : null
  const protectBase = mixed || metric?.basis === 'VRAM'
  const frameGoal = target?.frameGoal
  const before = frameGoal ? gameGoalChecks(parts, frameGoal).estimates : []
  const work = target?.applicable && target.needed ? facts ?? pcFacts(parts) : null
  const products = input.productsByKind[kind] ?? []
  const review = startReview(input.counts?.[kind], products.length)
  const scored: ScoredProduct[] = []
  const excluded = new Set(input.excludedIds ?? [])
  for (const product of products) {
    if (excluded.has(product.id)) { review.excluded++; continue }
    if (product.referenceOnly) { review.referenceOnly++; continue }
    if (!Number.isSafeInteger(product.priceKrw) || product.priceKrw <= 0) { review.noPrice++; continue }
    const match = platformMatch(kind, parts, product)
    if (match !== 'MATCH') { review[match]++; continue }
    const ram = kind === 'RAM' ? ramModules(product.specification) : null
    if (kind === 'RAM' && !ram) { review.invalidKit++; continue }
    const vramBytes = product.specification?.vramBytes
    const vramGiB = kind === 'GPU' ? resolveVram({ displayName: product.name,
      specs: { vramBytes: typeof vramBytes === 'number' ? vramBytes : null } }).gib : null
    const render = metric?.basis === 'GPU_RENDER' ? gpuRenderScore(product.name) : null
    const base = ram ? ram.quantity * ram.capacityBytes / GIB
      : metric?.basis === 'GPU_RENDER' && !mixed ? null : productScore(kind, product.name, metric ? 'WORK' : cpuMetric)
    const score = metricScore(metric, base, render, vramGiB)
    if (score === null || score <= 0 || (mixed && base === null)) { review.noScore++; continue }
    // VRAM만 필요한 경우에도 기존 GPU보다 상대 점수가 낮다고 확인된 제품은 피한다.
    if ((currentScore !== null && score < currentScore) ||
        (protectBase && raw !== null && base !== null && base < raw)) {
      if (metric) review.workloadRegression++
      else review.noGain++
      continue
    }
    // CPU 코어·VRAM만 부족한 작업에서 벤치마크 점수만 오르는 제품은 해결책이 아니다.
    const cores = product.specification?.coreCount
    if (work && ((kind === 'CPU' && work.cores !== null && (typeof cores !== 'number' || !Number.isSafeInteger(cores) || cores <= work.cores))
      || (kind === 'GPU' && work.vramGiB !== null && (vramGiB === null || vramGiB <= work.vramGiB)))) {
      review.noProgress++
      continue
    }
    let meets: boolean | null
    let revealsCpuLimit = false
    let passesGraphics = false
    if (frameGoal) {
      const after = gameGoalChecks(replaceWithProduct(parts, kind, product), frameGoal)
      if (losesFrames(before, after.estimates)) { review.regression++; continue }
      revealsCpuLimit = kind === 'GPU' && (after.CPU === 'FAIL' ||
        (after.CPU === 'UNKNOWN' && after.estimates.some(frame => frame.cpuTarget === 'BORDERLINE')))
      passesGraphics = after.graphicsVerdict === 'PASS'
      meets = after[kind] === 'UNKNOWN' ? null : after[kind] === 'PASS'
    } else {
      meets = meetsTarget(target, score, vramGiB, product)
    }
    // 현재 사양이 미확인인 작업도 추가 비교에서 확정 미달 제품을 제안하지 않는다.
    if (target?.applicable && target.needed === null && meets === false) { review.noProgress++; continue }
    if (target?.needed === false && meets !== true) { review.noGain++; continue }
    // 용량·코어 부족을 해결하는 교체는 점수 상승 폭이 작아도 남긴다.
    if (currentScore !== null && score < currentScore * (kind === 'RAM' ? 1.01 : MIN_GAIN) &&
      !(currentVideoScore !== null && base !== null && base >= currentVideoScore * MIN_GAIN) &&
      !(target?.needed === true && meets === true)) {
      review.noGain++
      continue
    }
    scored.push({ ...product, score, vramGiB, ...(mixed && base !== null && { videoScore: base }),
      ratio: currentScore ? score / currentScore : null,
      meetsTarget: meets, ...(frameGoal && { passesGraphics }), ...(revealsCpuLimit && { revealsCpuLimit: true }) })
  }
  const installedCount = kind === 'RAM' ? installedMemory(parts).quantity : null
  scored.sort((a, b) => a.priceKrw - b.priceKrw || b.score - a.score ||
    (b.videoScore ?? 0) - (a.videoScore ?? 0) || compareRamLayout(a, b, installedCount) ||
    compareProductNames(a.name, b.name) || a.id.localeCompare(b.id))
  // CPU·GPU를 함께 바꾸면 한 부품의 점수 순서만으로 최종 FPS를 비교할 수 없다.
  const paired = frameGoal && input.kinds.includes('CPU') && input.kinds.includes('GPU') &&
    input.targets.GPU?.needed !== false
  const list: ScoredProduct[] = []
  for (const product of scored) {
    if (paired || !list.some((other) => other.priceKrw <= product.priceKrw && other.score >= product.score &&
      (!product.passesGraphics || other.passesGraphics) &&
      (other.videoScore ?? 0) >= (product.videoScore ?? 0) &&
      Number(other.meetsTarget === true) >= Number(product.meetsTarget === true))) list.push(product)
  }
  review.alternatives = scored.length - list.length
  review.kept = list.length
  review.withinBudget = list.filter((candidate) => candidate.priceKrw <= input.budgetWon).length
  review.lowestKrw = list[0]?.priceKrw ?? null
  return { list, review, currentScore, currentVideoScore }
}

type RankedCombo = { choices: (ScoredProduct | null)[]; total: number; gain: number }
type Combo = RankedCombo & { met: number; render: number }
type KindData = KindCandidates & { kind: UpgradePartKind; target: KindTarget | undefined }

/** 로그 개선 폭을 후보마다 한 번 계산한다. 현재 자료가 없으면 후보끼리만 비교하고 표시 배율은 null로 둔다. */
function gainsFor(data: KindData, fastestRenderer: number) {
  const { list, target, currentScore, currentVideoScore } = data
  const metric = target?.metric
  const base = currentScore ?? Math.min(...list.map(choice => choice.score))
  const videoBase = currentVideoScore ?? Math.min(...list.map(choice => choice.videoScore ?? Infinity))
  return list.map(choice => {
    const ratio = choice.score / base
    let gain = Math.log(ratio)
    let render = 0
    if (data.kind === 'RAM' || metric?.basis === 'VRAM') {
      const minimum = data.kind === 'RAM' ? target?.minScore : target?.minVramGiB
      const cap = Math.max(target?.applicable ? 1 : 1.25, (minimum ?? 0) / base)
      gain = Math.log(Math.min(ratio, cap))
    } else if (metric) {
      const relative = choice.videoScore !== undefined ? choice.videoScore / videoBase : ratio
      gain = metric.weight * Math.log(relative)
      if (metric.renderWeight) {
        render = metric.renderWeight * Math.log(Math.max(1, choice.score / fastestRenderer))
      }
    }
    return { choice, gain, render }
  })
}

const NO_TARGET: KindTarget = { minScore: null, minVramGiB: null, needed: null }

// 게임에서는 점수 순으로 후보를 줄이기 전에 최종 목표를 통과하는 조합부터 찾는다.
// RAM 용량은 프레임 계산과 독립적이므로 같은 CPU·GPU 조합을 모듈별로 다시 진단하지 않는다.
type Choice = { choice: ScoredProduct | null; gain: number; render: number }
const KEEP_CHOICE: Choice = { choice: null, gain: 0, render: 0 }

function gameSolutions({ parts, targets }: PlanInput, goal: FrameGoal, kinds: UpgradePartKind[], choices: Choice[][]): RankedCombo[] {
  if (targets.CPU?.needed === false && targets.GPU?.needed === false) return []
  const forKind = (kind: UpgradePartKind) => choices[kinds.indexOf(kind)] ?? [KEEP_CHOICE]
  const memory = forKind('RAM').filter(({ choice }) => choice ? choice.meetsTarget : targets.RAM?.needed === false)
  if (!memory.length) return []
  const solutions: RankedCombo[] = []
  for (const cpu of forKind('CPU')) {
    const processor = cpu.choice
    if (!processor && targets.CPU?.needed === true) continue
    for (const gpu of forKind('GPU')) {
      const graphics = gpu.choice
      if (!graphics && targets.GPU?.needed === true) continue
      if (processor && graphics) {
        // 한 부품으로 충분하면 경계에 있던 다른 부품까지 구매하지 않는다.
        if (processor.passesGraphics || graphics.passesGraphics) continue
        const checkCpu = targets.CPU?.needed === false || targets.CPU?.frameCpuStatus === 'MISSING_GPU_DATA'
        if (checkCpu && !graphics.revealsCpuLimit) continue
        if (targets.GPU?.needed === false) continue
        const next = replaceWithProduct(replaceWithProduct(parts, 'CPU', processor), 'GPU', graphics)
        if (gameGoalChecks(next, goal).graphicsVerdict !== 'PASS') continue
      } else if (!(processor ?? graphics)?.passesGraphics) continue

      for (const ram of memory) {
        const selected = { CPU: cpu, GPU: gpu, RAM: ram }
        solutions.push({ choices: kinds.map(kind => selected[kind].choice),
          total: (processor?.priceKrw ?? 0) + (graphics?.priceKrw ?? 0) + (ram.choice?.priceKrw ?? 0),
          gain: cpu.gain + gpu.gain + ram.gain })
      }
    }
  }
  return solutions
}

function itemsOf(parts: PartInput[], kindData: KindData[], choices: (ScoredProduct | null)[]): PlanItem[] {
  return kindData.map((data, index) => {
    const choice = choices[index] ?? null
    const target = data.target ?? NO_TARGET
    const currentLabel = parts.filter((part) => part.type === data.kind).map((part) => part.displayName).join(', ') || '입력 없음'
    const note = choice ? null : data.list.length === 0
      ? noCandidateReason(data.kind, data.review)
      : target.needed === true && !data.list.some(candidate => candidate.meetsTarget === true)
        ? '목표를 채우는 제품 없음' : !data.review.withinBudget || target.needed === true ? '예산 부족' : null
    return { kind: data.kind, currentLabel, target, choice,
      meets: choice ? choice.meetsTarget : target.needed === null ? null : !target.needed, note }
  })
}

function reasonOf(items: PlanItem[], neededCount: number, hasUnknownTargets: boolean): string {
  const met = items.filter((item) => item.target.needed === true && item.choice && item.meets === true).length
  const withUnknown = (reason: string) => hasUnknownTargets
    ? `${reason} 일부 부품의 목표 충족 여부는 추가 확인이 필요합니다.` : reason
  if (!items.some((item) => item.choice)) {
    if (items.length === 0) return '바꿀 부품이 없습니다.'
    if (neededCount === 0) return !hasUnknownTargets
      ? '지금 구성으로 목표를 충족합니다.' : '판단에 필요한 부품·목표 자료를 확인해 주세요.'
    return withUnknown(items.some((item) => item.note === '예산 부족') ? '예산 안에서 바꿀 수 있는 부품이 없습니다.'
      : '목표 기준을 충족하는 제품을 확인하지 못했습니다.')
  }
  if (neededCount === 0) return hasUnknownTargets
    ? '목표 충족 여부는 추가 확인이 필요한 참고 구성입니다.'
    : '목표는 이미 충족하며, 더 빠르게 하는 참고 구성입니다.'
  const reason = met < neededCount ? `부족한 부품 ${neededCount}개 중 ${met}개 해결`
    : hasUnknownTargets ? '확인된 부족 부품을 모두 해결합니다.' : '부족한 부품을 모두 해결합니다.'
  return withUnknown(reason)
}

// GPU를 교체해야 비로소 해당 해상도를 추정할 수 있거나 CPU 한계가 드러날 수 있다.
// 유지한 부품도 최종 구성으로 다시 검사한다. 직접 변경과 자동 추천이 같은 경로를 쓴다.
function assessPlan(plan: UpgradePlan, context: Pick<UpgradeOptions, 'gameContext' | 'neededCount' | 'hasUnknownTargets'>): UpgradePlan {
  const { gameContext, neededCount, hasUnknownTargets } = context
  if (!gameContext) return { ...plan, reason: reasonOf(plan.items, neededCount, hasUnknownTargets) }
  const result = gameGoalChecks(applyPlan(gameContext.parts, plan), gameContext.goal)
  const gameVerdict = result.verdict
  const items = plan.items.map((item) => {
    const meets = result[item.kind] === 'UNKNOWN' ? null : result[item.kind] === 'PASS'
    const note = !item.choice && item.target.needed === false
      ? meets === false ? '교체 후 목표 미달' : meets === null ? '교체 후 확인 필요' : null
      : item.note
    return { ...item, meets, note }
  })
  let reason = reasonOf(items, neededCount, hasUnknownTargets || gameVerdict === 'UNKNOWN')
  if (!plan.custom && !neededCount && !plan.totalKrw && items.some(item => item.target.reviewForFps)) {
    reason = '이 플랜의 예산 안에서 목표 FPS를 충족할 조합을 확인할 수 없어 자동 교체를 보류했습니다.'
  }
  if (gameVerdict === 'PASS' && hasUnknownTargets) reason = '최종 구성으로 선택한 게임의 목표 충족이 예상됩니다.'
  if (gameVerdict === 'FAIL' && items.some((item) => item.choice) &&
    items.every((item) => item.target.needed !== true || item.meets === true)) {
    reason = '교체 후에도 일부 게임의 권장 사양 또는 목표 FPS에 미달합니다.'
  }
  return { ...plan, gameVerdict, items, reason }
}

/**
 * 게임은 각 한도에서 전체 목표를 충족하는 조합이 우선이다. 나머지는 해결한 부족 부품 수로 비교한다.
 * 가성비: 예산 안에서 1원당 성능 향상이 가장 큰 조합(가격 대비 성능).
 * 추천: 예산 안에서 성능 향상이 가장 큰 조합. 최고 성능: 예산의 1.5배 안에서 성능 향상이 가장 큰 조합.
 */
export function buildUpgradeOptions(input: PlanInput): UpgradeOptions {
  const { parts, budgetWon } = input
  const kinds = UPGRADE_PART_KINDS.filter(kind => input.kinds.includes(kind) && isRelevant(kind, input.targets))
  const facts = kinds.some(kind => input.targets[kind]?.metric) ? pcFacts(parts) : null
  const kindData: KindData[] = kinds.map(kind => ({ kind, target: input.targets[kind], ...candidatesFor(kind, input, facts) }))
  const neededMet = (index: number, choice: ScoredProduct | null) =>
    kindData[index].target?.needed === true && choice?.meetsTarget === true ? 1 : 0

  // 교체하지 않는 부품까지 포함한다. 후보나 가격에 따라 현재 PC의 기준점이 변하면 안 된다.
  const renderers = kindData.filter(data => data.target?.metric?.renderWeight)
  const fastestRenderer = Math.max(facts?.cpuScore ?? 0, facts?.gpuRenderScore ?? 0) ||
    Math.min(...renderers.flatMap(data => data.list.map(choice => choice.score)))
  const choicesByKind = kindData.map(data => [KEEP_CHOICE, ...gainsFor(data, fastestRenderer)])
  const goal = input.targets.CPU?.frameGoal ?? input.targets.GPU?.frameGoal
  const neededCount = kindData.filter(data => data.target?.needed === true).length
  const unknown = (target?: KindTarget) => target?.applicable !== false && target?.needed == null
  const hasUnknownTargets = Object.values(input.targets).some(unknown) || kindData.some(data => unknown(data.target))
  const solutions = goal ? gameSolutions(input, goal, kinds, choicesByKind) : []

  // 각 단계에서 한도를 넘은 조합은 버리고, 해결 개수별로 '더 비싼데 향상이 같거나 작은' 조합도 버린다.
  // 남는 조합은 해결 개수별 가격-향상 경계선이라 안을 모두 여기서 고를 수 있다.
  const frontier = (limit: number): RankedCombo[] => {
    const passing = solutions.filter(combo => combo.total <= limit)
    if (passing.length) return passing
    let combos: Combo[] = [{ choices: [], total: 0, met: 0, gain: 0, render: 0 }]
    choicesByKind.forEach((choices, index) => {
      // 부분 개선만 가능하면 FPS 확인을 위해 추가 조회한 부품은 그대로 둔다.
      const target = kindData[index].target
      const available = goal && (hasUnknownTargets || neededCount > 0) && target?.needed !== true ? [KEEP_CHOICE] : choices
      const next = combos.flatMap(combo => available.map(({ choice, gain, render }) => ({
        choices: [...combo.choices, choice],
        total: combo.total + (choice?.priceKrw ?? 0),
        met: combo.met + neededMet(index, choice),
        // CPU와 GPU 중 빠른 장치의 이득을 한 번만 더한다. 부품 순서는 CPU → GPU → RAM이다.
        gain: combo.gain + gain + Math.max(0, render - combo.render),
        render: Math.max(combo.render, render),
      }))).filter(combo => combo.total <= limit)
      // GPU에 따라 CPU 렌더 이득이 사라질 수 있다. 두 장치를 모두 반영한 뒤 조합을 줄인다.
      if (renderers.length > 1 && kindData[index].kind === 'CPU') {
        combos = next
        return
      }
      next.sort((a, b) => a.total - b.total || b.gain - a.gain)
      const bestGains = new Map<number, number>()
      combos = next.filter((combo) => {
        const bestGain = bestGains.get(combo.met)
        if (bestGain !== undefined && bestGain >= combo.gain) return false
        bestGains.set(combo.met, combo.gain)
        return true
      })
    })
    // 부족한 부품을 가장 많이 해결하는 조합만 비교한다.
    const topMet = Math.max(0, ...combos.map((combo) => combo.met))
    return combos.filter((combo) => combo.met === topMet)
  }
  const byGain = (a: RankedCombo, b: RankedCombo) => b.gain - a.gain || a.total - b.total
  const pool = frontier(budgetWon)
  const perWon = (a: RankedCombo, b: RankedCombo) => b.gain / b.total - a.gain / a.total || a.total - b.total
  const cheapest = [...pool].sort((a, b) => a.total - b.total || b.gain - a.gain)[0]
  // 가성비: 예산 안에서 1원당 성능 향상이 가장 큰 조합. 바꿀 것이 없으면 유지.
  const value = pool.filter((combo) => combo.total > 0 && combo.gain > 0).sort(perWon)[0] ?? cheapest
  const bestInBudget = [...pool].sort(byGain)[0]
  // 최고 성능은 예산을 조금 넘어도 고른다(예산의 1.5배까지, 화면에 초과 금액을 함께 보여 준다).
  // 상한이 없으면 예산과 관계없이 항상 카탈로그의 가장 비싼 조합이 나와 비교 의미가 없다.
  const best = frontier(budgetWon * BEST_BUDGET_RATIO).sort(byGain)[0]
  // 추천은 최고 성능 안과 중복되더라도 예산 안에서 가장 빠른 조합을 유지한다.
  const balanced = bestInBudget
  const minimumFixPrices = kindData.filter((data) => data.target?.needed === true).map((data) =>
    data.list.filter((choice) => choice.meetsTarget === true).reduce((min, choice) => Math.min(min, choice.priceKrw), Infinity))
  const fullFixTotal = solutions.length ? solutions.reduce((min, combo) => Math.min(min, combo.total), Infinity)
    : minimumFixPrices.reduce((sum, price) => sum + price, 0)
  const fullFixKrw = Number.isFinite(fullFixTotal) && fullFixTotal > budgetWon ? fullFixTotal : null

  const context = { gameContext: goal ? { parts, goal } : undefined, neededCount, hasUnknownTargets }
  const planOf = (option: PlanOption, combo: RankedCombo): UpgradePlan => {
    const items = itemsOf(parts, kindData, combo.choices)
    return assessPlan({ option, items, totalKrw: combo.total, budgetWon, reason: '', fullFixKrw, custom: false }, context)
  }
  return {
    plans: { VALUE: planOf('VALUE', value), BALANCED: planOf('BALANCED', balanced), BEST: planOf('BEST', best) },
    bestWithinBudget: planOf('BEST', bestInBudget),
    cheapestWithinBudget: planOf('VALUE', cheapest),
    cheapestFixKrw: Number.isFinite(Math.min(...minimumFixPrices)) ? Math.min(...minimumFixPrices) : null,
    reviews: Object.fromEntries(kindData.map((data) => [data.kind, data.review])),
    candidates: Object.fromEntries(kindData.map((data) => [data.kind, data.list])),
    ...context,
  }
}

/** 이전 방식(성능 우선·예산 위주) 호환용. 예산 위주는 예산 안 가장 싼 조합, 성능 우선은 예산 안 가장 빠른 조합이다. */
export function buildUpgradePlan(input: PlanInput & { priority: RecommendPriority }): UpgradePlan {
  const { bestWithinBudget, cheapestWithinBudget } = buildUpgradeOptions(input)
  return input.priority === 'PERFORMANCE' ? bestWithinBudget : cheapestWithinBudget
}

/** 사용자가 고른 안에서 부품 하나를 다른 후보로 바꾸거나 유지로 돌린 구성. 총액·충족 여부를 다시 계산한다. */
export function applyOverrides(plan: UpgradePlan, overrides: PlanOverrides, options: UpgradeOptions): UpgradePlan {
  if (!Object.keys(overrides).length) return plan
  const items = plan.items.map((item) => {
    const override = overrides[item.kind]
    if (override === undefined) return item
    if (override === KEEP) return { ...item, choice: null, meets: item.target.needed === null ? null : !item.target.needed,
      note: item.target.needed === true ? '직접 유지' : null }
    const choice = options.candidates[item.kind]?.find((product) => product.id === override)
    return choice ? { ...item, choice, meets: choice.meetsTarget, note: null } : item
  })
  if (items.every((item, index) => item === plan.items[index])) return plan
  const totalKrw = items.reduce((sum, item) => sum + (item.choice?.priceKrw ?? 0), 0)
  return assessPlan({ ...plan, items, totalKrw, custom: true }, options)
}

/**
 * 게임 목표에 필요한 점수. CPU는 공식 권장 예시의 게임 점수, GPU는 권장 예시 점수와 목표 FPS에 필요한 배율(현재 GPU × 배율) 중
 * 높은 값을 쓴다. 게임마다 가장 쉬운 품질 단계 기준이며, 모르면 null.
 */
export function gameTargetScore(kind: UpgradePartKind, parts: PartInput[], games: string[],
  resolution: FrameResolution, targetFps: number): number | null {
  const targets: number[] = []
  for (const name of games) {
    const game = Object.hasOwn(GAME_REQUIREMENTS, name) ? GAME_REQUIREMENTS[name] : undefined
    if (!game) continue
    if (kind === 'RAM') { targets.push(game.recommended.ramGiB); continue }
    if (kind === 'CPU') {
      // 공식 권장 예시(Intel 또는 AMD)는 서로 대체 가능한 예라서 게임 점수가 낮은 쪽을 기준으로 둔다.
      const known = game.recommended.cpu.map((model) => findDatasetModel(model, CPU_GAMING_DATASET))
        .filter((model): model is string => model !== null).map((model) => CPU_GAMING_DATASET.scores[model])
      if (known.length) targets.push(Math.min(...known))
      continue
    }
    const baseline = comparePartScore(kind, parts, game.recommended.gpu).baselineScore
    if (baseline !== null) targets.push(baseline)
    const current = currentPartScore('GPU', parts)
    const multipliers = estimateGameFrames(parts, name, resolution, targetFps)
      .flatMap((estimate) => estimate.gpuTarget === 'MEETS' ? [1]
        : estimate.gpuTarget === 'BELOW' && estimate.requiredGpuMultiplier !== null ? [estimate.requiredGpuMultiplier] : [])
    if (current !== null && multipliers.length) targets.push(current * Math.min(...multipliers))
  }
  return targets.length ? Math.max(...targets) : null
}

const maxOf = (values: (number | undefined)[]) => {
  const known = values.filter((value): value is number => typeof value === 'number')
  return known.length ? Math.max(...known) : null
}

// 개발 도구는 GPU로 컴파일을 가속한다고 가정하지 않는다. 확인된 VRAM 부족만 해결한다.
export function isRelevant(kind: UpgradePartKind, targets: PlanInput['targets']): boolean {
  const target = targets[kind]
  // 입력한 CPU를 교체로 정규화하지 않는다. 독립적으로 확인한 GPU·RAM 부족만 검토한다.
  const status = targets.CPU?.frameCpuStatus
  if (status === 'MISSING_CPU_DATA') return kind !== 'CPU' && target?.needed === true
  // 미확인 항목이 남은 자동 추천과 모든 목표 충족 후 사용자가 요청한 추가 비교를 구분한다.
  if (status && target?.needed === false && !target.reviewForFps &&
    (targets.CPU?.needed === null || targets.GPU?.needed === null)) return false
  return target?.metric?.basis !== 'VRAM' || target.needed === true
}

/** 추천과 조건 변경 미리보기가 동일한 부품만 검토해야 적용 후에도 결과가 같다. */
export function planSelection(targets: PlanInput['targets']) {
  const applicable = Object.values(targets).filter(target => target.applicable !== false)
  const satisfied = applicable.length > 0 && applicable.every(target => target.needed === false)
  const needed = UPGRADE_PART_KINDS.filter(kind => targets[kind]?.needed === true && isRelevant(kind, targets))
  if (needed.length) {
    const selected = UPGRADE_PART_KINDS.filter(kind => needed.includes(kind) || targets[kind]?.reviewForFps)
    return { selected, satisfied }
  }
  // 모델·용량을 먼저 확인해야 하는 게임은 상품으로 입력 누락을 대신하지 않는다.
  if (targets.CPU?.frameGoal && !satisfied && !applicable.some(target => target.reviewForFps)) {
    return { selected: [], satisfied }
  }
  const selected = UPGRADE_PART_KINDS.filter(kind => kind !== 'RAM' && isRelevant(kind, targets))
  return { selected, satisfied }
}

/** 3단계의 게임별·프로그램별 판정을 사용한다. 기준 자체가 없는 부품은 미입력과 구분한다. */
export function planTargets(parts: PartInput[], goal: UpgradeGoal): PlanInput['targets'] {
  if (goal.purpose === 'GAME') {
    const games = goal.games.filter((name) => Object.hasOwn(GAME_REQUIREMENTS, name))
    if (!games.length) return {}
    const frameGoal = { games: goal.games, resolution: goal.resolution, targetFps: goal.targetFps }
    const checks = gameGoalChecks(parts, frameGoal)
    const reviewCpu = checks.canReviewFrames && checks.CPU === 'PASS' && checks.GPU !== 'PASS' &&
      checks.estimates.some(frame => mayLimitWithNewGpu(parts, frame, goal.targetFps))
    const target = (kind: UpgradePartKind): KindTarget => ({
      minScore: gameTargetScore(kind, parts, games, goal.resolution, goal.targetFps),
      minVramGiB: kind === 'GPU' ? maxOf(games.map((name) => GAME_REQUIREMENTS[name].recommended.vramGiB)) : null,
      needed: checks[kind] === 'UNKNOWN' ? null : checks[kind] === 'FAIL',
      reviewForFps: (kind === 'CPU' && reviewCpu) || (kind !== 'RAM' && checks.canReviewFrames && checks[kind] === 'UNKNOWN'),
      frameGoal: kind === 'RAM' ? undefined : frameGoal,
    })
    return {
      CPU: { ...target('CPU'), cpuLimited: checks.cpuLimited, frameCpuStatus: checks.frameCpuStatus },
      GPU: { ...target('GPU'), uncertain: checks.uncertain },
      RAM: target('RAM'),
    }
  }
  if (goal.purpose === 'CREATION' || goal.purpose === 'DEVELOPMENT') {
    const levels: Requirement[] = goal.programs.flatMap((program) => Object.hasOwn(PROGRAM_PROFILES, program)
      ? [selectedRequirement(PROGRAM_PROFILES[program], goal.workload, goal.videoResolution)] : [])
    if (!levels.length) return {}
    const facts = pcFacts(parts)
    const metrics = workloadMetrics(goal)
    const ram = maxOf(levels.map((level) => level.ramGiB))
    const vram = maxOf(levels.map((level) => level.vramGiB))
    const cores = maxOf(levels.map((level) => level.cores))
    const check = (current: number | null, minimum: number | null) => ({
      applicable: minimum !== null, needed: minimum === null || current === null ? null : current < minimum,
    })
    return {
      CPU: { metric: metrics.CPU, minScore: null, minVramGiB: null, minCores: cores, ...check(facts.cores, cores) },
      GPU: { metric: metrics.GPU, minScore: null, minVramGiB: vram, ...check(facts.vramGiB, vram) },
      RAM: { minScore: ram, minVramGiB: null, ...check(facts.ramGiB, ram) },
    }
  }
  return {}
}

const GIB = 1024 ** 3

export function ramModules(specification: CatalogSpecification | undefined): { quantity: number; capacityBytes: number } | null {
  const quantity = specification?.moduleCount, capacityBytes = specification?.moduleCapacityBytes
  return typeof quantity === 'number' && Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 64 &&
    typeof capacityBytes === 'number' && Number.isSafeInteger(capacityBytes) && capacityBytes > 0 && Number.isSafeInteger(quantity * capacityBytes)
    ? { quantity, capacityBytes } : null
}

export function replaceWithProduct(parts: PartInput[], kind: UpgradePartKind, product: PricedProduct): PartInput[] {
  const ram = kind === 'RAM' ? ramModules(product.specification) : null
  const replaced = withReplacedPart(parts, kind, product.name, product.id)
  return replaced.map((part) => {
    if (part.catalogProductId !== product.id || part.type !== kind) return part
    const spec = product.specification
    return { ...part, quantity: ram?.quantity ?? 1, specs: kind === 'RAM'
      ? { capacityBytes: ram?.capacityBytes ?? null, memoryType: typeof spec?.memoryType === 'string' ? spec.memoryType : null }
      : kind === 'CPU' ? { cores: typeof spec?.coreCount === 'number' ? spec.coreCount : null }
        : { vramBytes: typeof spec?.vramBytes === 'number' ? spec.vramBytes : null } }
  })
}

/**
 * 한 종류의 부품을 후보 제품으로 바꾼 가상 구성. 같은 종류의 기존 부품(RAM 여러 개 등)은 모두 빠진다.
 * 이 이름만 받는 함수는 용량을 확정하지 않는다. 실제 플랜은 replaceWithProduct에서 카탈로그 제원을 반영한다.
 * 카탈로그 상품 ID를 주면 연결된 부품으로 두어 호환성 검사에 쓸 수 있다.
 */
export function withReplacedPart(parts: PartInput[], kind: UpgradePartKind, name: string, productId: string | null = null): PartInput[] {
  const index = parts.findIndex((part) => part.type === kind)
  const replacement: PartInput = { type: kind, displayName: name, rawName: null, quantity: 1, source: 'MANUAL',
    catalogProductId: productId, matchStatus: productId ? 'MATCHED' : 'UNMATCHED',
    specs: {} }
  const others = parts.filter((part) => part.type !== kind)
  return index < 0 ? [...parts, replacement] : [...others.slice(0, index), replacement, ...others.slice(index)]
}

/** 플랜의 교체 부품을 모두 반영한 최종 구성. */
export function applyPlan(parts: PartInput[], plan: UpgradePlan): PartInput[] {
  return plan.items.reduce((next, item) => item.choice ? replaceWithProduct(next, item.kind, item.choice) : next, parts)
}
