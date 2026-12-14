import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput } from '../src/features/pc-scan/types.ts'
import { defaultGoal, type UpgradeGoal } from '../src/features/planner/plannerGoal.ts'
import { buildPlatformOptions } from '../src/features/planner/platformRecommendation.ts'
import { assessPerformance } from '../src/features/planner/planPerformance.ts'
import { applyPlan, buildUpgradeOptions, planTargets, type PricedProduct } from '../src/features/planner/upgradeRecommendation.ts'

const GIB = 1024 ** 3
function part(type: PartInput['type'], displayName: string, specs: PartInput['specs'] = {}, quantity = 1): PartInput {
  return { type, displayName, specs, quantity, source: 'MANUAL', rawName: null, matchStatus: 'UNMATCHED', catalogProductId: null }
}
function product(name: string, priceKrw: number, specification: PricedProduct['specification']): PricedProduct {
  return { name, id: name, priceKind: 'CURRENT', priceKrw, priceSource: 'TEST', priceUrl: null, specification }
}
const blender: UpgradeGoal = { ...defaultGoal(), purpose: 'CREATION', programs: ['Blender'], workload: 'LIGHT' }
const resolve: UpgradeGoal = { ...blender, programs: ['DaVinci Resolve'] }
const game: UpgradeGoal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'] }
const ram = part('RAM', 'DDR4', { capacityBytes: 16 * GIB }, 2)
const rtx2060 = part('GPU', 'GeForce RTX 2060', { vramBytes: 6 * GIB })
const rx7600 = product('Radeon RX 7600', 250_000, { vramBytes: 8 * GIB })
const rtx5060 = product('GeForce RTX 5060', 400_000, { vramBytes: 8 * GIB })
const rx7700 = product('Radeon RX 7700 XT', 400_000, { vramBytes: 12 * GIB })

function options(goal: UpgradeGoal, products: PricedProduct[], gpu = rtx2060) {
  const parts = [part('CPU', 'Ryzen 7 5800X', { cores: 8 }), ram, gpu]
  return buildUpgradeOptions({ parts, targets: planTargets(parts, goal), kinds: ['GPU'], productsByKind: { GPU: products },
    budgetWon: goal.budgetWon, cpuMetric: goal.purpose === 'GAME' ? 'GAME' : 'WORK' })
}

test('Blender에서 RTX 2060보다 렌더링이 느린 RX 7600은 VRAM 8GB를 채워도 단독 후보에서 제외한다', () => {
  const result = options(blender, [rx7600])
  assert.deepEqual(result.candidates.GPU, [])
  assert.equal(result.cheapestFixKrw, null)
  assert.equal(result.reviews.GPU?.workloadRegression, 1)
  for (const plan of Object.values(result.plans)) assert.equal(plan.items[0].choice, null)
  assert.equal(options(resolve, [rx7600]).plans.BALANCED.items[0].choice?.id, rx7600.id)
})

test('같은 가격의 RTX 5060과 RX 7700 XT는 Blender와 게임·영상 편집에서 우선순위가 뒤집힌다', () => {
  const products = [rtx5060, rx7700]
  const render = options(blender, products).plans.BALANCED.items[0]
  assert.equal(render.choice?.id, rtx5060.id)
  assert.equal(render.meets, true)
  for (const goal of [resolve, game]) {
    assert.equal(options(goal, products).plans.BALANCED.items[0].choice?.id, rx7700.id)
  }
})

test('Blender와 Resolve의 선택 순서는 결과를 바꾸지 않고 어느 한쪽의 성능도 떨어뜨리지 않는다', () => {
  const forward = { ...blender, programs: ['Blender', 'DaVinci Resolve'] }
  const reverse = { ...forward, programs: [...forward.programs].reverse() }
  const first = options(forward, [rx7600, rx7700, rtx5060])
  const second = options(reverse, [rtx5060, rx7700, rx7600])
  assert.ok(first.plans.BALANCED.items[0].choice)
  for (const key of ['VALUE', 'BALANCED', 'BEST'] as const) {
    assert.equal(first.plans[key].items[0].choice?.id, second.plans[key].items[0].choice?.id)
  }
  assert.ok(!first.candidates.GPU?.some((candidate) => candidate.id === rx7600.id))
  // 반대 방향도 확인한다. RTX 3060은 12GB를 채우고 렌더 점수는 높지만 영상용 상대 점수가 낮다.
  const current = part('GPU', 'Radeon RX 7600', { vramBytes: 8 * GIB })
  const rtx3060 = product('GeForce RTX 3060 12GB', 300_000, { vramBytes: 12 * GIB })
  const mixed = options({ ...reverse, workload: 'MEDIUM' }, [rtx3060], current)
  assert.equal(mixed.plans.BALANCED.items[0].target.minVramGiB, 12)
  assert.deepEqual(mixed.candidates.GPU, [])
})

test('Blender에서 VRAM이 불명확한 제품이나 게임 점수만 있는 제품으로 목표를 해결하지 않는다', () => {
  const memoryUnknown = product('GeForce RTX 4060 Ti', 340_000, { vramBytes: null })
  assert.deepEqual(options(blender, [memoryUnknown]).candidates.GPU, [])
  const noRender = product('Radeon RX 580 8GB', 120_000, { vramBytes: 8 * GIB })
  const current = part('GPU', 'GeForce GT 730', { vramBytes: 2 * GIB })
  const result = options(blender, [noRender, rtx5060], current)
  assert.equal(result.reviews.GPU?.noScore, 1)
  const choice = result.plans.BALANCED.items[0].choice
  assert.equal(choice?.id, rtx5060.id)
  assert.equal(choice?.ratio, null)
})

test('Blender 추천은 예산과 최고 성능 1.5배 상한을 각각 지키고 동점이면 저렴한 제품을 고른다', () => {
  const goal = { ...blender, budgetWon: 400_000 }
  const fast = { ...rtx5060, priceKrw: 600_000 }
  const { plans } = options(goal, [fast, rx7700])
  assert.equal(plans.VALUE.totalKrw, 400_000)
  assert.equal(plans.BALANCED.totalKrw, 400_000)
  assert.equal(plans.BEST.items[0].choice?.id, fast.id)
  const over = options(goal, [{ ...fast, priceKrw: 600_001 }, rx7700])
  assert.equal(over.plans.BEST.items[0].choice?.id, rx7700.id)
  const cheaper = { ...rtx5060, id: 'less-expensive', priceKrw: 399_999 }
  assert.equal(options(goal, [rtx5060, cheaper]).plans.BALANCED.items[0].choice?.id, cheaper.id)
})

test('보드 교체안에서도 Blender 렌더링이 느려지는 GPU를 제외하고 필요한 GPU 비용을 포함한다', () => {
  const parts = [part('CPU', 'Core i5-10400F', { cores: 6 }), part('MOTHERBOARD', 'ASUS PRIME B460M-A'), ram, rtx2060]
  const cpu = product('Core i5-14600KF', 260_000, { socketCode: 'LGA1700', coreCount: 14, hasIntegratedGraphics: false })
  const board = product('ASUS PRIME H610M-K D4', 80_000, { socketCode: 'LGA1700', memoryType: 'DDR4',
    memoryFormFactor: 'DIMM', memorySlotCount: 2, maxMemoryBytes: 64 * GIB })
  const compare = (gpu: PricedProduct[]) => buildPlatformOptions({ parts, goal: blender, boards: [board],
    products: { CPU: [cpu], GPU: gpu } })
  assert.deepEqual(compare([rx7600]).candidates, [])
  const result = compare([rx7600, rtx5060])
  assert.equal(result.candidates[0]?.gpu?.id, rtx5060.id)
  assert.equal(result.lowestKrw, cpu.priceKrw + board.priceKrw + rtx5060.priceKrw)
})

test('같은 예산으로 하나만 바꿀 때 Premiere 내보내기는 4K에서 GPU, 8K에서 CPU 개선이 크다', () => {
  const parts = [part('CPU', 'Ryzen 5 5600', { cores: 6 }), part('RAM', 'DDR4', { capacityBytes: 32 * GIB }, 2),
    part('GPU', 'GeForce RTX 4060 Ti 16GB', { vramBytes: 16 * GIB })]
  const cpu = product('Ryzen 9 3900X', 400_000, { socketCode: 'AM4', coreCount: 12 })
  const gpu = product('GeForce RTX 5070 Ti 16GB', 400_000, { vramBytes: 16 * GIB })
  for (const videoResolution of ['4K', '8K'] as const) {
    const goal = { ...blender, programs: ['Premiere Pro'], videoResolution }
    const { plans } = buildUpgradeOptions({ parts, targets: planTargets(parts, goal), kinds: ['CPU', 'GPU'],
      productsByKind: { CPU: [cpu], GPU: [gpu] }, budgetWon: 400_000, cpuMetric: 'WORK' })
    const expected = videoResolution === '4K' ? gpu : cpu
    for (const plan of Object.values(plans)) assert.equal(plan.items.find(item => item.choice)?.choice?.id, expected.id)
  }
})

test('Blender의 두 렌더 시간을 합산하지 않아 이미 빠른 GPU에 불필요한 CPU 비용을 더하지 않는다', () => {
  const parts = [part('CPU', 'Ryzen 7 5800X', { cores: 8 }), ram, part('GPU', 'GeForce RTX 3060 12GB', { vramBytes: 12 * GIB })]
  const cpu = product('Ryzen 9 5950X', 300_000, { socketCode: 'AM4', coreCount: 16 })
  const { plans } = buildUpgradeOptions({ parts, targets: planTargets(parts, blender), kinds: ['CPU', 'GPU'],
    productsByKind: { CPU: [cpu], GPU: [rtx5060] }, budgetWon: 800_000, cpuMetric: 'WORK' })
  for (const plan of Object.values(plans)) assert.equal(plan.totalKrw, rtx5060.priceKrw)
  const cpuOnly = buildUpgradeOptions({ parts, targets: planTargets(parts, blender), kinds: ['CPU', 'GPU'],
    productsByKind: { CPU: [cpu], GPU: [] }, budgetWon: 800_000, cpuMetric: 'WORK' })
  assert.equal(cpuOnly.plans.BEST.totalKrw, 0)
})

test('컴파일은 CPU 원점수 대신 기준점 환산 시간으로 비교하며 VS Code와 Unity에 GPU를 추천하지 않는다', () => {
  const parts = [part('CPU', 'Ryzen 5 7600', { cores: 6 }), ram, rtx2060]
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'DEVELOPMENT', programs: ['VS Code', 'Unity'] }
  const faster = product('Ryzen 9 9900X', 500_000, { socketCode: 'AM5', coreCount: 12 })
  const slower = product('Ryzen 9 7950X', 450_000, { socketCode: 'AM5', coreCount: 16 })
  const { candidates, plans } = buildUpgradeOptions({ parts, targets: planTargets(parts, goal), kinds: ['CPU', 'GPU'],
    productsByKind: { CPU: [faster, slower], GPU: [rx7700] }, budgetWon: 1_000_000, cpuMetric: 'WORK' })
  assert.equal(candidates.GPU, undefined)
  assert.equal(plans.BALANCED.items[0].choice?.id, faster.id)
  assert.equal(plans.BEST.totalKrw, faster.priceKrw)
})

test('Android Studio는 부족한 VRAM만 채우고 초과 용량에 가산하지 않는다', () => {
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'DEVELOPMENT', programs: ['Android Studio'] }
  const slow = product('Radeon RX 580 8GB', 100_000, { vramBytes: 8 * GIB })
  const result = options(goal, [slow, rx7600, rtx5060, rx7700])
  assert.equal(result.reviews.GPU?.workloadRegression, 1)
  assert.equal(result.plans.BEST.totalKrw, rx7600.priceKrw)
  assert.equal(result.plans.BEST.items[0].choice?.ratio, 8 / 6)
  assert.equal(options(goal, [rx7700], part('GPU', 'GeForce RTX 5060', { vramBytes: 8 * GIB })).plans.BEST.totalKrw, 0)
})

test('제작 3종에서 렌더 성능 하락을 피하면 CPU가 예산 밖인 경우 최종 판정에 미달을 남긴다', () => {
  const parts = [part('CPU', 'Ryzen 5 7600', { cores: 6 }), part('RAM', 'DDR5', { capacityBytes: 8 * GIB }, 2),
    part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GIB })]
  const goal = { ...blender, workload: 'MEDIUM' as const, programs: ['Premiere Pro', 'DaVinci Resolve', 'Blender'] }
  const cpu = product('Ryzen 9 7900X', 500_000, { socketCode: 'AM5', coreCount: 12 })
  const gpu = product('GeForce RTX 5070 12GB', 1_000_000, { vramBytes: 12 * GIB })
  const kit = product('DDR5 32GB', 1_100_000, { memoryType: 'DDR5', moduleCount: 2, moduleCapacityBytes: 16 * GIB })
  const { plans, candidates } = buildUpgradeOptions({ parts, targets: planTargets(parts, goal), kinds: ['CPU', 'GPU', 'RAM'],
    productsByKind: { CPU: [cpu], GPU: [rx7700, gpu], RAM: [kit] }, budgetWon: 1_500_000, cpuMetric: 'WORK' })
  assert.deepEqual(candidates.GPU?.map(p => p.id), [gpu.id])
  const performance = assessPerformance(applyPlan(parts, plans.BEST), goal)
  assert.match(performance.detail, /Blender · CPU 코어 부족/)
  assert.notEqual(performance.tone, 'good')
})

test('현재 VRAM이 미확인이면 Premiere 8K에 부족하다고 확인된 12GB 제품을 권하지 않는다', () => {
  const goal: UpgradeGoal = { ...blender, programs: ['Premiere Pro'], videoResolution: '8K' }
  const result = options(goal, [rx7700], part('GPU', 'GeForce RTX 3060'))
  assert.equal(result.plans.BALANCED.items[0].target.needed, null)
  assert.equal(result.reviews.GPU?.noProgress, 1)
  assert.equal(result.plans.BALANCED.totalKrw, 0)
})
