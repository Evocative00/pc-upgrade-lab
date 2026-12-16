import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput } from '../src/features/pc-scan/types.ts'
import { assessPerformance } from '../src/features/planner/planPerformance.ts'
import { defaultGoal, type UpgradeGoal } from '../src/features/planner/plannerGoal.ts'
import { recoveryAdvice } from '../src/features/planner/recoveryAdvice.ts'
import { previewRecovery as previewWithPlans } from '../src/features/planner/recoveryPreview.ts'
import type { UpgradeProducts } from '../src/features/planner/recommendationProducts.ts'
import {
  applyOverrides, applyPlan, buildUpgradeOptions, KEEP, planSelection, planTargets, type PricedProduct,
} from '../src/features/planner/upgradeRecommendation.ts'

const GiB = 1024 ** 3
function previewRecovery(input: Parameters<typeof previewWithPlans>[0]) {
  return previewWithPlans(input).map(proposal => {
    if (proposal.kind !== 'BUDGET') return proposal
    const { plan, ...summary } = proposal
    assert.equal(plan.totalKrw, summary.goal.budgetWon)
    assert.deepEqual(plan.items.flatMap(item => item.choice ? [item.choice.name] : []), summary.products)
    assert.equal(assessPerformance(applyPlan(input.parts, plan), summary.goal).tone, 'good')
    return summary
  })
}
function part(type: PartInput['type'], displayName: string, specs: PartInput['specs'], quantity = 1): PartInput {
  return { type, displayName, specs, quantity, source: 'MANUAL', rawName: null, matchStatus: 'UNMATCHED', catalogProductId: null }
}
function product(name: string, priceKrw: number, specification: PricedProduct['specification']): PricedProduct {
  return { name, id: name, priceKrw, specification }
}
const cpu = part('CPU', 'Ryzen 7 9800X3D', { cores: 8 })
const gpu = part('GPU', 'GeForce RTX 4070', { vramBytes: 12 * GiB })
const old = part('GPU', 'GeForce RTX 2060', { vramBytes: 6 * GiB })
const ram = part('RAM', 'DDR5', { capacityBytes: 16 * GiB }, 2)
const small = part('RAM', 'DDR5', { capacityBytes: 8 * GiB }, 2)
const gpu8 = product('GeForce RTX 5060', 425_390, { vramBytes: 8 * GiB })
const gpu12 = product('Radeon RX 7700 XT', 300_000, { vramBytes: 12 * GiB })
const kit = product('DDR5 32GB (2x16GB)', 160_000,
  { memoryType: 'DDR5', moduleCount: 2, moduleCapacityBytes: 16 * GiB })
const game: UpgradeGoal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'], budgetWon: 300_000 }
const work: UpgradeGoal = { ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro'], budgetWon: 400_000 }
const blender = { ...work, programs: ['Blender'] }

function setup(parts: PartInput[], goal: UpgradeGoal, products: UpgradeProducts, excludedIds: string[] = []) {
  const targets = planTargets(parts, goal)
  const { selected } = planSelection(targets)
  const options = buildUpgradeOptions({ parts, targets, kinds: selected, productsByKind: products, budgetWon: goal.budgetWon,
    cpuMetric: goal.purpose === 'GAME' ? 'GAME' : 'WORK', excludedIds })
  return { parts, goal, products, selected, options, excludedIds }
}

test('처음부터 예산 안에서 목표를 채우면 조건 변경을 제안하지 않는다', () => {
  const input = setup([cpu, old, ram], work, { GPU: [gpu8, gpu12] })
  const plan = input.options.plans.BALANCED
  assert.equal(plan.totalKrw, gpu12.priceKrw)
  assert.equal(assessPerformance(applyPlan(input.parts, plan), work).tone, 'good')
  assert.deepEqual(previewRecovery(input), [])
  assert.equal(input.goal.budgetWon, 400_000)
})

test('GPU와 메모리가 모두 필요하면 목표를 채우는 조합의 총액으로 예산 변경을 제안한다', () => {
  const input = setup([cpu, old, small], work, { GPU: [gpu8, gpu12], RAM: [kit] })
  assert.equal(input.options.cheapestFixKrw, 160_000)
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: { ...work, videoResolution: 'FHD' }, totalKrw: 0, products: [] },
    { kind: 'BUDGET', goal: { ...work, budgetWon: 460_000 }, totalKrw: 460_000, products: [gpu12.name, kit.name] },
  ])
})

test('장착 모델은 교체 상품 수에서 빼고 실제 상품의 가격 누락을 안내한다', () => {
  const parts = [cpu, old, ram]
  const reference = { ...gpu12, referenceOnly: true }
  const adviceFor = (products: PricedProduct[]) => {
    const { options } = setup(parts, work, { GPU: products })
    return recoveryAdvice(planTargets(parts, work), options, options.plans.BALANCED, work, false, false)
  }
  assert.equal(adviceFor([reference])?.title, '비교할 상품 정보가 부족합니다')
  assert.equal(adviceFor([reference, { ...gpu8, priceKrw: 0 }])?.title, '비교 가능한 가격이 없습니다')
})

test('단품 합산액을 알 수 없을 때 예산 초과 안의 금액으로 실제 추천 안을 다시 확인한다', () => {
  const input = setup([cpu, old, ram], game, { GPU: [gpu8] })
  input.options.plans.BALANCED.fullFixKrw = null
  assert.equal(input.options.plans.BEST.totalKrw, 425_390)
  assert.deepEqual(previewRecovery(input), [
    { kind: 'BUDGET', goal: { ...game, budgetWon: 425_390 }, totalKrw: 425_390, products: [gpu8.name] },
  ])
  assert.deepEqual(previewRecovery({ ...input, excludedIds: [gpu8.id] }), [])
  assert.deepEqual(previewRecovery({ ...input, selected: [] }), [])
})

test('발로란트 4K 60 FPS는 점수가 낮아도 목표를 채운 GPU를 먼저 고르고 제외 시에만 다른 조건을 제안한다', () => {
  const parts = [part('CPU', 'Ryzen 5 5600', { cores: 6 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 8 * GiB }, 2)]
  const goal: UpgradeGoal = { ...game, games: ['발로란트'], resolution: '4K', budgetWon: 500_000 }
  const cheapest = product('ASRock Intel Arc B580 Challenger 12GB OC', 454_000, { vramBytes: 12 * GiB })
  const alternative = product('MSI GeForce RTX 3060 VENTUS 2X 8G OC', 472_590, { vramBytes: 8 * GiB })
  const unknown = product('Sapphire PULSE Radeon RX 7600 8GB', 493_440, { vramBytes: 8 * GiB })
  const products = { CPU: [], GPU: [alternative, unknown,
    product('MSI GeForce RTX 3060 VENTUS 2X 12G OC', 528_200, { vramBytes: 12 * GiB }),
    product('MSI GeForce RTX 5060 8G VENTUS 2X OC', 668_760, { vramBytes: 8 * GiB }),
    product('Sapphire PULSE Radeon RX 7700 XT 12GB', 726_440, { vramBytes: 12 * GiB }),
    cheapest,
  ] }
  const input = setup(parts, goal, products)
  assert.equal(input.options.hasUnknownTargets, true)
  assert.equal(input.options.plans.BALANCED.fullFixKrw, null)
  for (const plan of [input.options.plans.BALANCED, input.options.plans.VALUE, input.options.cheapestWithinBudget]) {
    assert.equal(plan.gameVerdict, 'PASS')
    assert.equal(plan.totalKrw, cheapest.priceKrw)
    assert.equal(plan.items.find(item => item.kind === 'GPU')?.choice?.id, cheapest.id)
    assert.doesNotMatch(plan.reason, /추가 확인|이미 충족/)
  }
  assert.equal(input.options.plans.BEST.totalKrw, 726_440)
  assert.deepEqual(previewRecovery(input), [])
  const manual = applyOverrides(input.options.plans.BALANCED, { GPU: unknown.id }, input.options)
  assert.equal(manual.custom, true)
  assert.equal(manual.gameVerdict, 'UNKNOWN')
  const fallback = setup(parts, goal, products, [cheapest.id])
  assert.equal(fallback.options.plans.BALANCED.totalKrw, alternative.priceKrw)
  assert.equal(fallback.options.plans.BALANCED.gameVerdict, 'PASS')
  assert.deepEqual(previewRecovery(fallback), [])
  assert.deepEqual(previewRecovery(setup(parts, goal, products, [cheapest.id, alternative.id])), [
    { kind: 'BUDGET', goal: { ...goal, budgetWon: 528_200 }, totalKrw: 528_200, products: ['MSI GeForce RTX 3060 VENTUS 2X 12G OC'] },
  ])
})

test('현재 GPU에 해상도 자료가 없고 교체 후 CPU가 경계라면 두 부품을 함께 검증한다', () => {
  const parts = [part('CPU', 'Ryzen 5 2600', { cores: 6 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 8 * GiB }, 2)]
  const goal: UpgradeGoal = { ...game, games: ['리그 오브 레전드'], resolution: 'QHD', targetFps: 144, budgetWon: 1_200_000 }
  const processor = product('Ryzen 5 5600', 155_360, { socketCode: 'AM4', coreCount: 6 })
  const graphics = product('Sapphire PULSE Radeon RX 7700 XT 12GB', 726_440, { vramBytes: 12 * GiB })
  const products = { CPU: [processor], GPU: [graphics] }
  const { options } = setup(parts, goal, products)
  for (const plan of Object.values(options.plans)) {
    assert.equal(plan.totalKrw, 881_800)
    assert.equal(plan.gameVerdict, 'PASS')
    assert.equal(applyOverrides(plan, { CPU: KEEP }, options).gameVerdict, 'UNKNOWN')
  }
  const lower = setup(parts, { ...goal, targetFps: 60 }, products).options.plans.BALANCED
  assert.equal(lower.gameVerdict, 'PASS')
  assert.equal(lower.totalKrw, graphics.priceKrw)
})

test('GPU에 따라 CPU의 예상 FPS 하한이 내려가면 조합을 검사하되 예산이 부족할 때 CPU만 추가하지 않는다', () => {
  const parts = [part('CPU', 'Ryzen 5 2600', { cores: 6 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 8 * GiB }, 2)]
  const goal: UpgradeGoal = { ...game, games: ['발로란트'], resolution: 'FHD', targetFps: 240, budgetWon: 648_800 }
  const products = {
    CPU: [product('Ryzen 5 5600', 155_360, { socketCode: 'AM4', coreCount: 6 })],
    GPU: [product('Sapphire PULSE Radeon RX 7600 8GB', 493_440, { vramBytes: 8 * GiB })],
  }
  assert.equal(planTargets(parts, goal).CPU?.needed, false)
  const input = setup(parts, goal, products)
  assert.deepEqual(input.selected, ['CPU', 'GPU'])
  assert.equal(input.options.plans.BALANCED.gameVerdict, 'PASS')
  assert.equal(input.options.plans.BALANCED.totalKrw, 648_800)
  const short = setup(parts, { ...goal, budgetWon: 450_000 }, products).options.plans.BALANCED
  assert.equal(short.totalKrw, 0)
  assert.equal(short.fullFixKrw, 648_800)

  // 배틀그라운드의 예시별 VRAM 비교는 미확인이지만 기존 GPU의 성능 부족은 독립적으로 확인된다.
  const pubg = setup(parts, { ...goal, games: ['배틀그라운드'], targetFps: 120 }, products)
  assert.deepEqual(pubg.selected, ['CPU', 'GPU'])
  assert.equal(pubg.options.plans.BALANCED.gameVerdict, 'PASS')
})

test('단품 GPU 판정이 같아도 실제 CPU와 조합한 FPS로 먼저 비교한다', () => {
  const parts = [part('CPU', 'Core i5-10400F', { cores: 6 }), part('GPU', 'GeForce GTX 1060 6GB', { vramBytes: 6 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 4 * GiB }, 2)]
  const goal: UpgradeGoal = { ...game, games: ['발로란트'], resolution: 'QHD', targetFps: 240, budgetWon: 1_500_000 }
  const meets = product('Sapphire PULSE Radeon RX 7700 XT 12GB', 726_440, { vramBytes: 12 * GiB })
  const edge = product('Sapphire PULSE Radeon RX 9070 XT 16GB', 1_452_500, { vramBytes: 16 * GiB })
  for (const GPU of [[meets, edge], [edge, { ...meets, priceKrw: 1_460_000 }]]) {
    const { options } = setup(parts, goal, { GPU })
    assert.deepEqual(options.candidates.GPU?.map(p => p.meetsTarget), [true, true])
    for (const plan of Object.values(options.plans)) {
      assert.equal(plan.items.find(item => item.kind === 'GPU')?.choice?.id, meets.id)
      assert.equal(assessPerformance(applyPlan(parts, plan), goal).tone, 'good')
    }
    const manual = applyOverrides(options.plans.BALANCED, { GPU: edge.id }, options)
    assert.equal(assessPerformance(applyPlan(parts, manual), goal).tone, 'caution')
  }
})

test('배틀그라운드에서 RAM 부족과 GPU 프레임 보류를 함께 검토하되 단품 미확인만으로 구매를 붙이지 않는다', () => {
  const parts = [part('CPU', 'Core i5-10400F', { cores: 6 }), part('GPU', 'GeForce GTX 1060 6GB', { vramBytes: 6 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 4 * GiB }, 2)]
  const goal: UpgradeGoal = { ...game, games: ['배틀그라운드'], budgetWon: 644_590 }
  const card = product('MSI GeForce RTX 3060 VENTUS 2X 8G OC', 472_590, { vramBytes: 8 * GiB })
  const memory = product('DDR4 16GB', 172_000, { memoryType: 'DDR4', moduleCapacityBytes: 16 * GiB, moduleCount: 1 })
  const products = { GPU: [card], RAM: [memory] }
  const input = setup(parts, goal, products)
  assert.deepEqual(input.selected, ['GPU', 'RAM'])
  assert.equal(input.options.neededCount, 1)
  assert.equal(input.options.plans.BALANCED.totalKrw, 644_590)
  assert.equal(input.options.plans.BALANCED.gameVerdict, 'PASS')
  assert.equal(applyOverrides(input.options.plans.BALANCED, { GPU: KEEP }, input.options).gameVerdict, 'UNKNOWN')
  const short = setup(parts, { ...goal, budgetWon: goal.budgetWon - 1 }, products)
  assert.equal(short.options.plans.BALANCED.totalKrw, 172_000)
  assert.equal(short.options.plans.BEST.gameVerdict, 'PASS')
  assert.equal(short.options.plans.BALANCED.gameVerdict, 'UNKNOWN')
  assert.ok(previewRecovery(short).some(p => p.kind === 'BUDGET' && p.totalKrw === 644_590))
  assert.deepEqual(setup([parts[0], part('GPU', 'GeForce GTX 1060', {}), parts[2]], goal, products).selected, ['RAM'])
  assert.equal(setup(parts, goal, products, [card.id]).options.plans.BALANCED.totalKrw, 172_000)
})

test('배틀그라운드 CPU 경계와 GPU 미달은 두 부품을 교체해 목표를 통과할 때 함께 추천한다', () => {
  const parts = [part('CPU', 'Ryzen 5 7600', { cores: 6 }), part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GiB }), small]
  const goal: UpgradeGoal = { ...game, games: ['배틀그라운드'], targetFps: 240, budgetWon: 1_498_000 }
  const products = { CPU: [product('AMD Ryzen 5 9600X', 399_000, { socketCode: 'AM5', coreCount: 6 })],
    GPU: [product('Sapphire PULSE Radeon RX 9070 16GB', 1_099_000, { vramBytes: 16 * GiB })] }
  const input = setup(parts, goal, products)
  assert.deepEqual(input.selected, ['CPU', 'GPU'])
  assert.equal(input.options.plans.BALANCED.gameVerdict, 'PASS')
  assert.equal(input.options.plans.BALANCED.totalKrw, goal.budgetWon)
  const short = setup(parts, { ...goal, budgetWon: goal.budgetWon - 1 }, products)
  assert.equal(short.options.plans.BALANCED.totalKrw, 1_099_000)
  assert.equal(short.options.plans.BEST.gameVerdict, 'PASS')
})

test('Blender 사양을 채우면서 다른 GPU를 고르면 선택한 플랜과 제안의 렌더 시간을 함께 보여 준다', () => {
  const parts = [part('CPU', 'Ryzen 5 5600', { cores: 6 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 8 * GiB }, 2)]
  const input = setup(parts, { ...blender, budgetWon: 800_000 }, {
    CPU: [product('AMD Ryzen 9 3900X', 395_960, { socketCode: 'AM4', coreCount: 12 })],
    GPU: [product('Sapphire PULSE Radeon RX 7600 8GB', 493_440, { vramBytes: 8 * GiB }),
      product('MSI GeForce RTX 5060 8G VENTUS 2X OC', 668_860, { vramBytes: 8 * GiB })],
    RAM: [product('Samsung DDR4-3200 32GB (2x16GB)', 120_000,
      { memoryType: 'DDR4', moduleCount: 2, moduleCapacityBytes: 16 * GiB })],
  })
  const [proposal] = previewRecovery(input)
  assert.equal(proposal.totalKrw, 1_009_400)
  assert.equal(proposal.comparison?.label, 'Blender · 렌더 시간 (BMW27 장면)')
  assert.match(proposal.comparison?.before ?? '', /GPU 약 5~9초/)
  assert.match(proposal.comparison?.after ?? '', /GPU 약 17~29초/)
})

test('예산 상한과 가격 유효성을 지키고 이미 제외된 제품을 되살리지 않는다', () => {
  const check = (priceKrw: number) => previewRecovery(setup([cpu, old, ram], blender, { GPU: [{ ...gpu8, priceKrw }] }))
  assert.equal(check(5_000_000)[0].goal.budgetWon, 5_000_000)
  for (const amount of [5_000_001, 425_390.5, 0, NaN]) assert.deepEqual(check(amount), [])
  assert.deepEqual(previewRecovery(setup([cpu, old, ram], blender, { GPU: [gpu8] }, [gpu8.id])), [])
})

test('게임 목표는 FPS와 해상도 중 하나만 바꾸고 가장 가까운 충족 지점을 찾는다', () => {
  const fps: UpgradeGoal = { ...game, games: ['리그 오브 레전드'], targetFps: 240 }
  assert.deepEqual(previewRecovery(setup([cpu, old, ram], fps, { GPU: [] })), [
    { kind: 'GOAL', goal: { ...fps, targetFps: 120 }, totalKrw: 0, products: [] },
  ])
  const resolution: UpgradeGoal = { ...game, games: ['발로란트'], resolution: '4K', targetFps: 144 }
  const rtx4060 = part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GiB })
  assert.deepEqual(previewRecovery(setup([cpu, rtx4060, ram], resolution, { GPU: [] })), [
    { kind: 'GOAL', goal: { ...resolution, resolution: 'QHD' }, totalKrw: 0, products: [] },
  ])
})

test('편집 해상도 완화 후 실제 추천 부품과 가격을 확인하고 불필요한 추가 하향은 하지 않는다', () => {
  const input = setup([cpu, old, small], { ...work, videoResolution: '8K' },
    { GPU: [{ ...gpu8, priceKrw: 200_000 }], RAM: [kit] })
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: work, totalKrw: 360_000, products: [gpu8.name, kit.name] },
  ])
  assert.deepEqual(previewRecovery({ ...input, excludedIds: [gpu8.id] }), [
    { kind: 'GOAL', goal: { ...work, videoResolution: 'FHD' }, totalKrw: 0, products: [] },
  ])
})

test('Resolve는 작업량을 완화하되 두 프로그램 조건을 동시에 낮추지는 않는다', () => {
  const resolve: UpgradeGoal = { ...work, programs: ['DaVinci Resolve'], workload: 'HEAVY' }
  assert.deepEqual(previewRecovery(setup([cpu, gpu, ram], resolve, {})), [
    { kind: 'GOAL', goal: { ...resolve, workload: 'MEDIUM' }, totalKrw: 0, products: [] },
  ])
  const both: UpgradeGoal = { ...resolve, programs: [...resolve.programs, 'Premiere Pro'], videoResolution: '8K' }
  assert.deepEqual(previewRecovery(setup([cpu, gpu, ram], both, {})), [])
})

test('GPU 후보가 예산을 넘어도 FPS 경계만 남은 경우에는 현재 PC로 확인된 가장 가까운 목표를 제안한다', () => {
  const parts = [part('CPU', 'Intel Core i5-10400F', { cores: 6 }),
    part('GPU', 'GeForce GTX 1060 6GB', { vramBytes: 6 * GiB }), part('RAM', 'DDR4', { capacityBytes: 8 * GiB })]
  const goal: UpgradeGoal = { ...game, games: ['발로란트'], targetFps: 144, budgetWon: 100_000 }
  const input = setup(parts, goal, { CPU: [], GPU: [gpu8] })
  assert.equal(input.options.plans.BALANCED.totalKrw, 0)
  assert.equal(input.options.plans.BALANCED.gameVerdict, 'UNKNOWN')
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: { ...goal, targetFps: 120 }, totalKrw: 0, products: [] },
    { kind: 'BUDGET', goal: { ...goal, budgetWon: 425_390 }, totalKrw: 425_390, products: [gpu8.name] },
  ])
  assert.deepEqual(previewRecovery(setup(parts.slice(0, 2), goal, input.products)), [])
})

test('CPU를 바꿀 수 없어도 FPS를 낮춘 뒤 GPU만 교체해 통과하는 조합을 찾는다', () => {
  const parts = [part('CPU', 'Intel Core i5-10400F', { cores: 6 }),
    part('GPU', 'GeForce GTX 1060 6GB', { vramBytes: 6 * GiB }), part('RAM', 'DDR4', { capacityBytes: 4 * GiB }, 2)]
  const card = product('Sapphire PULSE Radeon RX 7600 8GB', 493_440, { vramBytes: 8 * GiB })
  for (const [resolution, targetFps] of [['FHD', 120], ['QHD', 60]] as const) {
    const goal: UpgradeGoal = { ...game, games: ['리그 오브 레전드'], resolution, targetFps: 240, budgetWon: 500_000 }
    const input = setup(parts, goal, { CPU: [], GPU: [card] })
    assert.equal(input.options.plans.BALANCED.gameVerdict, 'FAIL')
    assert.deepEqual(previewRecovery(input), [
      { kind: 'GOAL', goal: { ...goal, targetFps }, totalKrw: 493_440, products: [card.name] },
    ])
  }
})

test('배틀그라운드 GTX 1060의 VRAM이 빠지면 FPS를 낮추기 전에 PC의 용량 확인을 안내한다', () => {
  const parts = [cpu, part('GPU', 'GeForce GTX 1060', {}), ram]
  const goal: UpgradeGoal = { ...game, games: ['배틀그라운드'], budgetWon: 800_000 }
  const input = setup(parts, goal, { CPU: [], GPU: [gpu8] })
  const { options } = input
  assert.deepEqual(input.selected, [])
  assert.equal(options.plans.BALANCED.totalKrw, 0)
  assert.equal(options.plans.BALANCED.gameVerdict, 'UNKNOWN')
  assert.deepEqual(previewRecovery(input), [])
  const advice = recoveryAdvice(planTargets(parts, goal), options, options.plans.BALANCED, goal, false, false)
  assert.equal(advice?.action, 'PC')
  assert.match(advice?.detail ?? '', /VRAM 용량/)
})

test('배틀그라운드의 사양을 통과하고 CPU 한계가 경계면 실제로 통과하는 FPS만 안내한다', () => {
  const parts = [part('CPU', 'Ryzen 5 7600', { cores: 6 }), part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GiB }), small]
  for (const [resolution, targetFps] of [['FHD', 120], ['QHD', 60]] as const) {
    const goal: UpgradeGoal = { ...game, games: ['배틀그라운드'], budgetWon: 100_000, targetFps: 240, resolution }
    const input = setup(parts, goal, { GPU: [gpu8] })
    const targets = planTargets(parts, goal)
    assert.equal(targets.CPU?.needed, null)
    const advice = recoveryAdvice(targets, input.options, input.options.plans.BALANCED, goal, false, false)
    assert.equal(advice?.action, 'GOAL')
    assert.equal(advice?.preview, true)
    assert.deepEqual(previewRecovery(input), [
      { kind: 'GOAL', goal: { ...goal, targetFps }, totalKrw: 0, products: [] },
    ])
  }
})

test('오버워치 2 CPU를 확인할 수 없으면 입력을 임의로 고치거나 충분한 GPU를 교체하지 않는다', () => {
  const goal: UpgradeGoal = { ...game, games: ['오버워치 2'] }
  const normal = part('CPU', 'Ryzen 5 5600', { cores: 6 })
  const products = {
    CPU: [product('Ryzen 7 5800X3D', 200_000, { socketCode: 'AM4', coreCount: 8 })],
    GPU: [product('GeForce RTX 4090', 200_000, { vramBytes: 24 * GiB })],
  }
  for (const cpus of [[], [normal, normal], [{ ...normal, quantity: 2 }], [part('CPU', 'Core i3-4150', {})]]) {
    const parts = [...cpus, gpu, ram]
    const input = setup(parts, goal, products)
    const { options } = input
    assert.deepEqual(input.selected, [])
    for (const plan of Object.values(options.plans)) {
      assert.equal(plan.gameVerdict, 'UNKNOWN')
      assert.equal(plan.totalKrw, 0)
      const advice = recoveryAdvice(planTargets(parts, goal), options, plan, goal, false, false)
      assert.equal(advice?.action, cpus[0]?.displayName === 'Core i3-4150' ? 'DIAGNOSIS' : 'PC')
      assert.match(advice.detail, /CPU/)
    }
    assert.deepEqual(previewRecovery(input), [])
  }
})

test('오버워치 2에서 한 부품만 경계에 있으면 이미 목표를 채운 다른 부품을 자동 교체하지 않는다', () => {
  const goal: UpgradeGoal = { ...game, games: ['오버워치 2'], targetFps: 144 }
  const products = {
    CPU: [product('Ryzen 7 9800X3D', 200_000, { socketCode: 'AM5', coreCount: 8 })],
    GPU: [product('GeForce RTX 4090', 400_000, { vramBytes: 24 * GiB })],
  }
  const cpuEdge = setup([part('CPU', 'Core i5-10400F', { cores: 6 }), gpu, ram], goal, products)
  assert.deepEqual(cpuEdge.selected, ['CPU'])
  const gpuEdge = setup([part('CPU', 'Ryzen 5 7600', { cores: 6 }), part('GPU', 'GeForce RTX 4060', {}), ram], goal, products)
  assert.deepEqual(gpuEdge.selected, ['GPU'])
  for (const input of [cpuEdge, gpuEdge]) {
    assert.equal(input.options.plans.BALANCED.totalKrw, 0)
    assert.equal(previewRecovery(input)[0]?.totalKrw, 0)
  }
})

test('오버워치 2에서 GPU 부족을 해결한 뒤 남은 CPU 경계도 목표 변경으로 다시 검증한다', () => {
  const parts = [part('CPU', 'Core i5-10400F', { cores: 6 }), part('GPU', 'GeForce GTX 1660 SUPER', { vramBytes: 6 * GiB }), ram]
  const goal: UpgradeGoal = { ...game, games: ['오버워치 2'], targetFps: 144 }
  const candidate = product('GeForce RTX 4070', 300_000, { vramBytes: 12 * GiB })
  const input = setup(parts, goal, { GPU: [candidate] })
  const { options } = input
  assert.equal(options.plans.BALANCED.gameVerdict, 'UNKNOWN')
  assert.equal(recoveryAdvice(planTargets(parts, goal), options, options.plans.BALANCED, goal, false, false)?.preview, true)
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: { ...goal, targetFps: 120 }, totalKrw: candidate.priceKrw,
      products: [candidate.name] },
  ])
})

test('오버워치 2에서 4K 측정 자료가 빠진 경우 소켓 수정 대신 재검증한 목표와 GPU를 제안한다', () => {
  const parts = [part('CPU', 'Core i5-10400F', { cores: 6 }), part('GPU', 'GeForce GTX 1060 6GB', { vramBytes: 6 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 4 * GiB }, 2)]
  const goal: UpgradeGoal = { ...game, games: ['오버워치 2'], resolution: '4K', targetFps: 240, budgetWon: 500_000 }
  const candidate = product('Sapphire PULSE Radeon RX 7600 8GB', 493_440, { vramBytes: 8 * GiB })
  const input = setup(parts, goal, {
    CPU: [product('Ryzen 7 5800X3D', 340_000, { socketCode: 'AM4', coreCount: 8 })], GPU: [candidate],
  })
  const { options } = input
  assert.equal(options.plans.BALANCED.totalKrw, 0)
  const advice = recoveryAdvice(planTargets(parts, goal), options, options.plans.BALANCED, goal, false, false)
  assert.equal(advice?.action, 'GOAL')
  assert.equal(advice.preview, true)
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: { ...goal, targetFps: 30 }, totalKrw: candidate.priceKrw,
      products: [candidate.name] },
  ])
})

test('오버워치 2 CPU 추정 경계에서는 확인된 FPS로만 낮추고 추정 근거가 빠지면 보류한다', () => {
  const cpu = part('CPU', 'Core i5-10400F', { cores: 6 })
  const parts = [cpu, part('GPU', 'GeForce RTX 4090', { vramBytes: 24 * GiB }), ram]
  const goal: UpgradeGoal = { ...game, games: ['오버워치 2'], targetFps: 144 }
  const input = setup(parts, goal, { CPU: [], GPU: [] })
  assert.equal(assessPerformance(parts, goal).tone, 'caution')
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: { ...goal, targetFps: 120 }, totalKrw: 0, products: [] },
  ])
  assert.deepEqual(previewRecovery(setup(parts.slice(1), goal, input.products)), [])
})

test('사이버펑크 FHD 120 FPS 경계는 원래 목표를 통과시키지 않고 60 FPS만 확인한다', () => {
  const parts = [cpu, gpu, ram]
  const input = setup(parts, { ...game, targetFps: 120 }, {})
  assert.equal(assessPerformance(parts, input.goal).tone, 'caution')
  const result = previewRecovery(input)
  assert.deepEqual(result, [{ kind: 'GOAL', goal: game, totalKrw: 0, products: [] }])
  assert.equal(assessPerformance(parts, result[0].goal).tone, 'good')
})

test('진단 자료 누락이나 VRAM 미확인이 남으면 충족을 약속하지 않는다', () => {
  const mixed = { ...game, games: [...game.games, '직접 입력한 게임'] }
  const input = setup([cpu, old, ram], mixed, { GPU: [gpu8] })
  assert.equal(input.options.plans.BALANCED.fullFixKrw, 425_390)
  assert.deepEqual(previewRecovery(input), [])
  assert.deepEqual(previewRecovery(setup([cpu, part('GPU', 'GeForce RTX 3060', {}), small], work, { RAM: [kit] })), [])
})
