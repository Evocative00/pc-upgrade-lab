import type { PartInput } from '../pc-scan/types.ts'
import { gpuModelKey } from '../pc/gpuVram.ts'
import { gameGoalChecks, losesFrames } from './gameGoal.ts'
import { boardFitsMemory, installedMemory, type InstalledMemory } from './platformMemory.ts'
import { primaryGpu } from './primaryGpu.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import type { UpgradeProducts } from './recommendationProducts.ts'
import { currentSocket, ddrGeneration, platformMatch } from './upgradePlatform.ts'
import {
  buildUpgradeOptions, currentPartScore, planTargets, productScore, ramModules, replaceWithProduct, withReplacedPart,
  type PricedProduct, type UpgradeOptions,
} from './upgradeRecommendation.ts'

export type PlatformInput = {
  parts: PartInput[]
  goal: UpgradeGoal
  products: UpgradeProducts
  boards: PricedProduct[]
  includeEstimates?: boolean
  excludedIds?: string[]
}

export type PlatformOption = {
  key: string
  parts: PartInput[]
  cpu: PricedProduct
  board: PricedProduct
  ram: PricedProduct | null
  gpu: PricedProduct | null
  totalKrw: number
  integratedGraphics: string | null
  uncertain: boolean
}

export type PlatformOptions = {
  candidates: PlatformOption[]
  lowestKrw: number | null
  lowestPriceKinds: PricedProduct['priceKind'][]
  reason: string | null
}

const GIB = 1024 ** 3
const none = (reason: string): PlatformOptions => ({ candidates: [], lowestKrw: null, lowestPriceKinds: [], reason })

// CPU가 실제로 부족하고 메인보드 유지로 해결하지 못하는 경우에만 추가 비교를 제안한다.
export function needsPlatformAlternative(parts: PartInput[], goal: UpgradeGoal, options: UpgradeOptions): boolean {
  const cpu = options.plans.BALANCED.items.find((item) => item.kind === 'CPU')
  if (!cpu?.target.needed || !currentSocket(parts)) return false
  const review = options.reviews.CPU
  if (!review || review.total === review.noPrice + review.noScore || review.UNKNOWN_PC ||
    review.CONFLICT_PC || review.UNSUPPORTED_PC) return false
  return !options.candidates.CPU?.some((product) => product.meetsTarget && product.priceKrw <= goal.budgetWon)
}

function boardPart(board: PricedProduct): PartInput | null {
  const spec = board.specification
  if (!spec || typeof spec.socketCode !== 'string' || typeof spec.memoryType !== 'string') return null
  return { type: 'MOTHERBOARD', quantity: 1, source: 'MANUAL', displayName: board.name, rawName: null,
    catalogProductId: board.id, matchStatus: 'MATCHED',
    specs: { socketCode: spec.socketCode, memoryType: spec.memoryType,
      chipset: typeof spec.chipset === 'string' ? spec.chipset : null } }
}

// null은 전량 재사용, undefined는 이 보드에 맞는 교체 키트도 찾지 못한 경우다.
function memoryForBoard(board: PricedProduct, installed: InstalledMemory, minimum: number,
  kits: PricedProduct[], part: PartInput): PricedProduct | null | undefined {
  const spec = board.specification!
  if (installed.status === 'KNOWN' && installed.capacityBytes! >= minimum &&
    boardFitsMemory(spec, installed.generation!, installed.quantity!, installed.capacityBytes!)) return null
  return kits.find((kit) => {
    const ram = ramModules(kit.specification)
    const generation = ddrGeneration(String(kit.specification?.memoryType ?? ''))
    if (!ram || !generation || kit.specification?.moduleFormFactor !== 'DIMM' ||
        platformMatch('RAM', [part], kit) !== 'MATCH') return false
    const total = ram.quantity * ram.capacityBytes
    return total >= minimum && boardFitsMemory(spec, generation, ram.quantity, total)
  })
}

function withBoard(parts: PartInput[], board: PartInput) {
  return parts.some((part) => part.type === 'MOTHERBOARD')
    ? parts.map((part) => part.type === 'MOTHERBOARD' ? board : part) : [...parts, board]
}

function byPrice(a: PricedProduct, b: PricedProduct) {
  return a.priceKrw - b.priceKrw || a.id.localeCompare(b.id)
}

/**
 * 현 보드용 3개 안과 독립된 비교다. 새 소켓의 CPU와 보드를 한 묶음으로만 바꾼다.
 * RAM은 보드마다 재사용 또는 목표 용량을 채우는 최저가 키트 하나를 고른다.
 * 서버 호환성 검사 전이므로 여기서 반환한 후보만으로 호환을 확정하지 않는다.
 */
export function buildPlatformOptions({ parts, goal, boards, products, includeEstimates = false, excludedIds = [] }: PlatformInput): PlatformOptions {
  const targets = planTargets(parts, goal)
  if (!targets.CPU?.needed) return none('현재 CPU에서 확인된 부족 항목이 없습니다.')
  const socket = currentSocket(parts)
  const cpus = parts.filter((part) => part.type === 'CPU')
  const installedBoards = parts.filter((part) => part.type === 'MOTHERBOARD')
  if (!socket || cpus.length !== 1 || cpus[0].quantity !== 1 || installedBoards.length > 1 ||
    installedBoards.some((part) => part.quantity !== 1)) return none('현재 CPU 한 개와 메인보드의 규격을 확인해 주세요.')
  const memory = installedMemory(parts)
  if (memory.status === 'CONFLICT' || memory.status === 'UNSUPPORTED') return none('기존 메모리와 보드의 규격 또는 모듈 종류를 확인해 주세요.')
  if (!memory.capacityBytes || !memory.quantity) return none('메모리 교체 비용을 계산하려면 현재 모듈별 용량과 개수를 입력해 주세요.')
  const minimum = Math.max(memory.capacityBytes, (targets.RAM?.minScore ?? 0) * GIB)
  const excluded = new Set(excludedIds)
  const eligible = (p: PricedProduct) => !p.referenceOnly && !excluded.has(p.id) && Number.isSafeInteger(p.priceKrw) &&
    p.priceKrw > 0 && (includeEstimates || p.priceKind !== 'ESTIMATE')
  const kits = (products.RAM ?? []).filter(eligible).sort(byPrice)
  const boardChoices = boards.filter(eligible).flatMap((board) => {
    const part = boardPart(board)
    if (!part || board.id === installedBoards[0]?.catalogProductId || part.specs.socketCode === socket) return []
    const ram = memoryForBoard(board, memory, minimum, kits, part)
    return ram === undefined ? [] : [{ board, part, ram }]
  })
  if (!boardChoices.length) return none('새 소켓에 맞는 메인보드와 메모리 구성을 현재 가격 범위에서 찾지 못했습니다.')

  const cpuMetric = goal.purpose === 'GAME' ? 'GAME' : 'WORK'
  const score = currentPartScore('CPU', parts, cpuMetric)
  const gpuParts = parts.filter((part) => part.type === 'GPU')
  const primary = primaryGpu(parts)
  const dedicated = primary && (primary.catalogProductId || gpuModelKey(primary.displayName))
  // 자동 수집에서 내장 GPU와 외장 한 장을 함께 읽은 경우에만 구 CPU의 내장 행을 뺀다.
  const integratedOnly = /^(?:Intel(?:\(R\))? (?:U?HD Graphics|Iris(?:\(R\))? Xe Graphics)|AMD Radeon(?:\(TM\))? Graphics)\b/i
  const dual = gpuParts.length === 2 && dedicated && gpuParts.some((part) =>
    part !== primary && !part.catalogProductId && integratedOnly.test(part.displayName.trim()))
  if ((gpuParts.length > 1 && !dual) || gpuParts.some((part) => part.quantity !== 1)) {
    return none('교체 후 사용할 그래픽카드 한 개를 지정해 주세요.')
  }
  const retained = dual ? parts.filter((part) => part.type !== 'GPU' || part === primary) : parts
  const graphics: (PricedProduct | null)[] = targets.GPU?.needed
    ? (buildUpgradeOptions({ parts, targets, cpuMetric, budgetWon: goal.budgetWon, kinds: ['GPU'],
      productsByKind: { GPU: products.GPU?.filter(eligible) }, includeEstimates }).candidates.GPU ?? [])
    : [null]
  if (!graphics.length) return none('같이 교체해야 하는 그래픽카드의 가격과 성능을 확인할 수 없습니다.')

  const frameGoal = targets.CPU.frameGoal
  const before = frameGoal ? gameGoalChecks(parts, frameGoal).estimates : []
  const candidates: PlatformOption[] = []
  let lowestKrw = Infinity
  let lowestPriceKinds: PricedProduct['priceKind'][] = []
  for (const cpu of (products.CPU ?? []).filter(eligible)) {
    const cpuSocket = cpu.specification?.socketCode
    if (typeof cpuSocket !== 'string' || cpuSocket === socket || cpu.id === cpus[0].catalogProductId) continue
    const nextScore = productScore('CPU', cpu.name, cpuMetric)
    if (nextScore === null || (score !== null && nextScore < score)) continue
    const choices = boardChoices.filter(({ part }) => part.specs.socketCode === cpuSocket &&
      platformMatch('CPU', [part], cpu) === 'MATCH')
    if (!choices.length) continue
    const withCpu = replaceWithProduct(retained, 'CPU', cpu)
    // 보드와 RAM 가격은 FPS와 코어 판정에 영향을 주지 않는다. CPU별로 목표에 맞는 GPU부터 찾는다.
    for (const gpu of graphics) {
      // 이전 CPU에 딸린 내장 그래픽과 그 VRAM을 새 CPU의 성능으로 계산하지 않는다.
      const model = cpu.specification?.integratedGraphicsModel
      const integratedGraphics = !gpu && !dedicated && cpu.specification?.hasIntegratedGraphics === true &&
        typeof model === 'string' && model.trim() ? model.trim() : null
      if (!gpu && !dedicated && !integratedGraphics) continue
      const next = gpu ? replaceWithProduct(withCpu, 'GPU', gpu)
        : integratedGraphics ? withReplacedPart(withCpu, 'GPU', integratedGraphics) : withCpu
      // 게임 판정은 목표 점수 계산과 프레임 추정을 CPU·GPU 조합마다 중복 실행하지 않는다.
      let uncertain: boolean, memorySatisfied: boolean
      if (frameGoal) {
        const check = gameGoalChecks(next, frameGoal)
        if (check.CPU !== 'PASS' || check.GPU === 'FAIL' ||
          (targets.GPU?.needed !== null && check.GPU === 'UNKNOWN') || losesFrames(before, check.estimates)) continue
        uncertain = check.uncertain.length > 0 || check.GPU === 'UNKNOWN'
        memorySatisfied = check.RAM === 'PASS'
      } else {
        const check = planTargets(next, goal)
        if (check.CPU?.needed !== false || check.GPU?.needed ||
          (targets.GPU?.needed !== null && check.GPU?.needed === null)) continue
        uncertain = check.GPU?.applicable !== false && check.GPU?.needed === null
        memorySatisfied = check.RAM?.applicable === false || check.RAM?.needed === false
      }
      // 같은 키트를 쓰는 보드는 RAM 판정도 같으므로 한 번만 재검사한다.
      const checkedMemory = new Map<string | null, boolean>([[null, memorySatisfied]])
      for (const { board, part, ram } of choices) {
        const finalParts = withBoard(ram ? replaceWithProduct(next, 'RAM', ram) : next, part)
        const kit = ram?.id ?? null
        if (!checkedMemory.has(kit)) {
          const check = planTargets(finalParts, goal).RAM
          checkedMemory.set(kit, check?.applicable === false || check?.needed === false)
        }
        if (!checkedMemory.get(kit)) continue
        const totalKrw = cpu.priceKrw + board.priceKrw + (ram?.priceKrw ?? 0) + (gpu?.priceKrw ?? 0)
        if (!Number.isSafeInteger(totalKrw)) continue
        if (totalKrw < lowestKrw) {
          lowestKrw = totalKrw
          lowestPriceKinds = [cpu, board, ram, gpu].flatMap((p) => p ? [p.priceKind] : [])
        }
        if (totalKrw > goal.budgetWon) continue
        const key = JSON.stringify([cpu.id, board.id, ram?.id, gpu?.id])
        candidates.push({ key, parts: finalParts, cpu, board, ram, gpu, totalKrw, integratedGraphics, uncertain })
      }
      // 같은 CPU와 보드에 더 비싼 GPU를 중복 노출하지 않는다.
      break
    }
  }
  candidates.sort((a, b) => Number(!!a.ram) - Number(!!b.ram) || a.totalKrw - b.totalKrw || a.key.localeCompare(b.key))
  return Number.isFinite(lowestKrw) ? { candidates, lowestKrw, lowestPriceKinds, reason: null }
    : none('현재 가격 범위에서 목표를 충족하는 CPU와 메인보드 조합을 찾지 못했습니다.')
}
