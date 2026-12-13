import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput } from '../src/features/pc-scan/types.ts'
import { assessPerformance } from '../src/features/planner/planPerformance.ts'
import { defaultGoal, type UpgradeGoal } from '../src/features/planner/plannerGoal.ts'
import { previewRecovery } from '../src/features/planner/recoveryPreview.ts'
import type { UpgradeProducts } from '../src/features/planner/recommendationProducts.ts'
import {
  buildUpgradeOptions, isRelevant, planTargets, UPGRADE_PART_KINDS, type PricedProduct,
} from '../src/features/planner/upgradeRecommendation.ts'

const GiB = 1024 ** 3
function part(type: PartInput['type'], displayName: string, specs: PartInput['specs'], quantity = 1): PartInput {
  return { type, displayName, specs, quantity, source: 'MANUAL', rawName: null, matchStatus: 'UNMATCHED', catalogProductId: null }
}
function product(name: string, priceKrw: number, specification: PricedProduct['specification'],
  priceKind: PricedProduct['priceKind'] = 'PAST'): PricedProduct {
  return { name, id: name, priceKrw, priceKind, specification, priceSource: null, priceUrl: null }
}
const cpu = part('CPU', 'Ryzen 7 9800X3D', { cores: 8 })
const gpu = part('GPU', 'GeForce RTX 4070', { vramBytes: 12 * GiB })
const old = part('GPU', 'GeForce RTX 2060', { vramBytes: 6 * GiB })
const ram = part('RAM', 'DDR5', { capacityBytes: 16 * GiB }, 2)
const small = part('RAM', 'DDR5', { capacityBytes: 8 * GiB }, 2)
const gpu8 = product('GeForce RTX 5060', 425_390, { vramBytes: 8 * GiB })
const gpu12 = product('Radeon RX 7700 XT', 300_000, { vramBytes: 12 * GiB }, 'ESTIMATE')
const kit = product('DDR5 32GB (2x16GB)', 160_000,
  { memoryType: 'DDR5', moduleCount: 2, moduleCapacityBytes: 16 * GiB }, 'STALE')
const game: UpgradeGoal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'], budgetWon: 300_000 }
const work: UpgradeGoal = { ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro'], budgetWon: 400_000 }
const blender = { ...work, programs: ['Blender'] }

function setup(parts: PartInput[], goal: UpgradeGoal, products: UpgradeProducts, includeEstimates = false, excludedIds: string[] = []) {
  const targets = planTargets(parts, goal)
  const needed = UPGRADE_PART_KINDS.filter(key => targets[key]?.needed)
  const selected = needed.length ? needed : UPGRADE_PART_KINDS.filter(key => key !== 'RAM' && isRelevant(key, targets))
  const options = buildUpgradeOptions({ parts, targets, kinds: selected, productsByKind: products, budgetWon: goal.budgetWon,
    cpuMetric: goal.purpose === 'GAME' ? 'GAME' : 'WORK', includeEstimates, excludedIds })
  return { parts, goal, products, selected, options, includeEstimates, excludedIds }
}

test('미리보기는 추정가 포함과 정확한 예산 변경을 별개로 검증하고 원래 목표를 우선한다', () => {
  const input = setup([cpu, old, ram], work, { GPU: [gpu8, gpu12] })
  assert.deepEqual(previewRecovery(input), [
    { kind: 'ESTIMATES', goal: work, totalKrw: 300_000, products: [gpu12.name], priceKinds: ['ESTIMATE'] },
    { kind: 'BUDGET', goal: { ...work, budgetWon: 425_390 }, totalKrw: 425_390, products: [gpu8.name], priceKinds: ['PAST'] },
  ])
  assert.deepEqual(previewRecovery(setup(input.parts, work, input.products, true)), [])
  assert.equal(input.goal.budgetWon, 400_000)
})

test('한 종류의 최저가나 부분 개선만 가능한 추정가로는 해결을 제안하지 않는다', () => {
  const input = setup([cpu, old, small], work, { GPU: [gpu8, gpu12], RAM: [kit] })
  assert.equal(input.options.cheapestFixKrw, 160_000)
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: { ...work, videoResolution: 'FHD' }, totalKrw: 0, products: [], priceKinds: [] },
    { kind: 'BUDGET', goal: { ...work, budgetWon: 585_390 }, totalKrw: 585_390, products: [gpu8.name, kit.name], priceKinds: ['PAST', 'STALE'] },
  ])
})

test('단품 합산액을 알 수 없을 때 예산 초과 안의 금액으로 실제 추천 안을 다시 확인한다', () => {
  const input = setup([cpu, old, ram], game, { GPU: [gpu8] })
  input.options.plans.BALANCED.fullFixKrw = null
  assert.equal(input.options.plans.BEST.totalKrw, 425_390)
  assert.deepEqual(previewRecovery(input), [
    { kind: 'BUDGET', goal: { ...game, budgetWon: 425_390 }, totalKrw: 425_390, products: [gpu8.name], priceKinds: ['PAST'] },
  ])
  assert.deepEqual(previewRecovery({ ...input, excludedIds: [gpu8.id] }), [])
  assert.deepEqual(previewRecovery({ ...input, selected: [] }), [])
})

test('발로란트 4K 60 FPS는 같은 예산의 GPU 직접 변경을 우선하고 제외 시에만 다른 조건을 제안한다', () => {
  const parts = [part('CPU', 'Ryzen 5 5600', { cores: 6 }), part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GiB }),
    part('RAM', 'DDR4', { capacityBytes: 8 * GiB }, 2)]
  const goal: UpgradeGoal = { ...game, games: ['발로란트'], resolution: '4K', budgetWon: 500_000 }
  const direct = product('MSI GeForce RTX 3060 VENTUS 2X 8G OC', 472_590, { vramBytes: 8 * GiB })
  const products = { CPU: [], GPU: [direct,
    product('Sapphire PULSE Radeon RX 7600 8GB', 493_440, { vramBytes: 8 * GiB }),
    product('MSI GeForce RTX 3060 VENTUS 2X 12G OC', 528_200, { vramBytes: 12 * GiB }),
    product('MSI GeForce RTX 5060 8G VENTUS 2X OC', 668_760, { vramBytes: 8 * GiB }),
    product('Sapphire PULSE Radeon RX 7700 XT 12GB', 726_440, { vramBytes: 12 * GiB }),
    product('ASRock Intel Arc B580 Challenger 12GB OC', 454_000, { vramBytes: 12 * GiB }, 'ESTIMATE'),
  ] }
  const input = setup(parts, goal, products)
  assert.equal(input.options.hasUnknownTargets, true)
  assert.equal(input.options.plans.BALANCED.fullFixKrw, null)
  assert.equal(input.options.plans.BALANCED.gameVerdict, 'UNKNOWN')
  assert.equal(input.options.plans.BEST.totalKrw, 726_440)
  const previews = previewRecovery(input)
  assert.equal(previews.length, 1)
  assert.ok(previews[0].kind === 'GPU')
  assert.equal(previews[0].product.id, direct.id)
  assert.equal(previews[0].totalKrw, 472_590)
  assert.deepEqual(previews[0].priceKinds, ['PAST'])
  assert.deepEqual(previewRecovery(setup(parts, goal, products, false, [direct.id])), [
    { kind: 'ESTIMATES', goal, totalKrw: 454_000, products: ['ASRock Intel Arc B580 Challenger 12GB OC'], priceKinds: ['ESTIMATE'] },
    { kind: 'BUDGET', goal: { ...goal, budgetWon: 668_760 }, totalKrw: 668_760, products: ['MSI GeForce RTX 5060 8G VENTUS 2X OC'], priceKinds: ['PAST'] },
  ])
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
  assert.deepEqual(previewRecovery(setup([cpu, old, ram], blender, { GPU: [gpu8] }, false, [gpu8.id])), [])
})

test('게임 목표는 FPS와 해상도 중 하나만 바꾸고 가장 가까운 충족 지점을 찾는다', () => {
  const fps: UpgradeGoal = { ...game, games: ['리그 오브 레전드'], targetFps: 240 }
  assert.deepEqual(previewRecovery(setup([cpu, old, ram], fps, { GPU: [] })), [
    { kind: 'GOAL', goal: { ...fps, targetFps: 120 }, totalKrw: 0, products: [], priceKinds: [] },
  ])
  const resolution: UpgradeGoal = { ...game, games: ['발로란트'], resolution: '4K', targetFps: 144 }
  const rtx4060 = part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GiB })
  assert.deepEqual(previewRecovery(setup([cpu, rtx4060, ram], resolution, { GPU: [] })), [
    { kind: 'GOAL', goal: { ...resolution, resolution: 'QHD' }, totalKrw: 0, products: [], priceKinds: [] },
  ])
})

test('편집 해상도 완화 후 실제 추천 부품과 가격을 확인하고 불필요한 추가 하향은 하지 않는다', () => {
  const input = setup([cpu, old, small], { ...work, videoResolution: '8K' },
    { GPU: [{ ...gpu8, priceKrw: 200_000 }], RAM: [kit] })
  assert.deepEqual(previewRecovery(input), [
    { kind: 'GOAL', goal: work, totalKrw: 360_000, products: [gpu8.name, kit.name], priceKinds: ['PAST', 'STALE'] },
  ])
  assert.deepEqual(previewRecovery({ ...input, excludedIds: [gpu8.id] }), [
    { kind: 'GOAL', goal: { ...work, videoResolution: 'FHD' }, totalKrw: 0, products: [], priceKinds: [] },
  ])
})

test('Resolve는 작업량을 완화하되 두 프로그램 조건을 동시에 낮추지는 않는다', () => {
  const resolve: UpgradeGoal = { ...work, programs: ['DaVinci Resolve'], workload: 'HEAVY' }
  assert.deepEqual(previewRecovery(setup([cpu, gpu, ram], resolve, {})), [
    { kind: 'GOAL', goal: { ...resolve, workload: 'MEDIUM' }, totalKrw: 0, products: [], priceKinds: [] },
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
    { kind: 'GOAL', goal: { ...goal, targetFps: 120 }, totalKrw: 0, products: [], priceKinds: [] },
    { kind: 'BUDGET', goal: { ...goal, budgetWon: 425_390 }, totalKrw: 425_390, products: [gpu8.name], priceKinds: ['PAST'] },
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
      { kind: 'GOAL', goal: { ...goal, targetFps }, totalKrw: 493_440, products: [card.name], priceKinds: ['PAST'] },
    ])
  }
})

test('사이버펑크 FHD 120 FPS 경계는 원래 목표를 통과시키지 않고 60 FPS만 확인한다', () => {
  const parts = [cpu, gpu, ram]
  const input = setup(parts, { ...game, targetFps: 120 }, {})
  assert.equal(assessPerformance(parts, input.goal).tone, 'caution')
  const result = previewRecovery(input)
  assert.deepEqual(result, [{ kind: 'GOAL', goal: game, totalKrw: 0, products: [], priceKinds: [] }])
  assert.equal(assessPerformance(parts, result[0].goal).tone, 'good')
})

test('진단 자료 누락이나 VRAM 미확인이 남으면 충족을 약속하지 않는다', () => {
  const mixed = { ...game, games: [...game.games, '직접 입력한 게임'] }
  const input = setup([cpu, old, ram], mixed, { GPU: [gpu8] })
  assert.equal(input.options.plans.BALANCED.fullFixKrw, 425_390)
  assert.deepEqual(previewRecovery(input), [])
  assert.deepEqual(previewRecovery(setup([cpu, part('GPU', 'GeForce RTX 3060', {}), small], work, { RAM: [kit] })), [])
})
