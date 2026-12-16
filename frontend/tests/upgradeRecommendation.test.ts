import assert from 'node:assert/strict'
import test from 'node:test'
import { boardFitsMemory, installedMemory } from '../src/features/planner/platformMemory.ts'
import { noCandidateReason, reviewDetails } from '../src/features/planner/candidateReview.ts'
import * as platform from '../src/features/planner/upgradePlatform.ts'
import type { PartInput, PartType } from '../src/features/pc-scan/types.ts'
import { defaultGoal, type UpgradeGoal } from '../src/features/planner/plannerGoal.ts'
import { buildCompatibilityRequest } from '../src/features/builder/compatibility.ts'
import { diagnoseGame } from '../src/features/planner/gameDiagnosis.ts'
import { GAME_REQUIREMENTS } from '../src/features/planner/gameRequirements.ts'
import {
  applyOverrides, applyPlan, buildUpgradeOptions, buildUpgradePlan, cpuSocket, KEEP, currentSocket, gameTargetScore, planTargets, withReplacedPart,
  type KindTarget, type PlanInput, type PricedProduct,
} from '../src/features/planner/upgradeRecommendation.ts'

const GIB = 1024 ** 3
function part(type: PartType, displayName: string, specs: PartInput['specs'] = {}, quantity = 1): PartInput {
  return { type, displayName, rawName: null, specs, quantity, source: 'MANUAL',
    catalogProductId: null, matchStatus: 'UNMATCHED' }
}
function product(name: string, priceKrw: number): PricedProduct {
  return { id: name, name, priceKrw }
}

const pc = [part('CPU', 'AMD Ryzen 5 5600'), part('MOTHERBOARD', 'MSI B550M PRO-VDH'),
  part('RAM', 'DDR4-3200 8GB', { capacityBytes: 8 * GIB }, 2), part('GPU', 'GeForce GTX 1660 SUPER'),
  part('STORAGE', 'Samsung 980 1TB')]
const products: PlanInput['productsByKind'] = {
  GPU: [product('Sapphire PULSE Radeon RX 7600 8GB', 489_400), product('MSI GeForce RTX 5060 8G VENTUS 2X OC', 668_860),
    product('Sapphire PULSE Radeon RX 7700 XT 12GB', 726_440)],
  CPU: [product('AMD Ryzen 7 5800X3D', 582_330), product('AMD Ryzen 9 3900X', 400_000), product('AMD Ryzen 7 9800X3D', 720_000)],
  RAM: [{ ...product('Samsung DDR4-3200 32GB (2x16GB)', 120_000),
    specification: { moduleCount: 2, moduleCapacityBytes: 16 * GIB, memoryType: 'DDR4' } },
    { ...product('G.SKILL DDR5-6000 32GB (2x16GB)', 150_000),
      specification: { moduleCount: 2, moduleCapacityBytes: 16 * GIB, memoryType: 'DDR5' } }],
}
const need = (minScore: number | null, needed: boolean | null = true): KindTarget => ({ minScore, minVramGiB: null, needed })
function plan(overrides: Partial<Parameters<typeof buildUpgradePlan>[0]>) {
  return buildUpgradePlan({ parts: pc, productsByKind: products, kinds: ['CPU', 'GPU', 'RAM'],
    targets: { GPU: need(200), CPU: need(60), RAM: need(32) }, priority: 'BUDGET', budgetWon: 2_000_000, cpuMetric: 'GAME',
    ...overrides })
}

test('CPU 이름과 메인보드 칩셋으로 소켓을 추정한다', () => {
  assert.equal(cpuSocket('AMD Ryzen 5 5600'), 'AM4')
  assert.equal(cpuSocket('AMD Ryzen 7 9800X3D'), 'AM5')
  assert.equal(cpuSocket('Intel Core i5-14400F'), 'LGA1700')
  assert.equal(cpuSocket('Intel Core i7-10700K'), 'LGA1200')
  assert.equal(currentSocket([part('CPU', 'Core i5-12400'), part('MOTHERBOARD', 'ASUS PRIME B760M-A')]), 'LGA1700')
  assert.equal(currentSocket(pc), 'AM4')
})

test('예산 위주는 부족한 부품을 모두 채우는 가장 싼 조합을 고른다', () => {
  const result = plan({})
  const names = Object.fromEntries(result.items.map((item) => [item.kind, item.choice?.name]))
  assert.equal(names.GPU, 'Sapphire PULSE Radeon RX 7600 8GB')
  // 3900X는 게임에서 5600보다 느려 후보가 아니고, 소켓이 다른 9800X3D도 빠진다.
  assert.equal(names.CPU, 'AMD Ryzen 7 5800X3D')
  assert.equal(names.RAM, 'Samsung DDR4-3200 32GB (2x16GB)')
  assert.equal(result.totalKrw, 489_400 + 582_330 + 120_000)
  assert.ok(result.items.every((item) => item.meets === true))
})

test('성능 우선은 같은 예산 안에서 더 큰 향상을 고른다', () => {
  const result = plan({ priority: 'PERFORMANCE' })
  assert.equal(result.items.find((item) => item.kind === 'GPU')?.choice?.name, 'Sapphire PULSE Radeon RX 7700 XT 12GB')
  assert.ok(result.totalKrw <= 2_000_000)
})

test('예산이 모자라면 채울 수 있는 부품만 바꾸고 나머지는 유지하며 전체 금액을 알려 준다', () => {
  const result = plan({ budgetWon: 700_000 })
  const changed = result.items.filter((item) => item.choice)
  assert.ok(changed.length >= 1 && changed.length < 3)
  assert.ok(result.totalKrw <= 700_000)
  assert.equal(result.fullFixKrw, 489_400 + 582_330 + 120_000)
  assert.ok(result.items.some((item) => !item.choice && item.note === '예산 부족'))
})

test('부족하지 않은 부품은 예산 위주에서 바꾸지 않는다', () => {
  const result = plan({ targets: { GPU: need(200), CPU: need(40, false), RAM: need(16, false) } })
  assert.deepEqual(result.items.filter((item) => item.choice).map((item) => item.kind), ['GPU'])
  assert.equal(result.items.find((item) => item.kind === 'CPU')?.note, null)
})

test('성능 우선과 예산 위주가 같은 후보를 성능과 비용에 따라 다르게 고른다', () => {
  const fastest = product('MSI GeForce RTX 3080 VENTUS 3X PLUS 10G OC LHR', 709_000)
  const options = buildUpgradeOptions({ ...optionInput(), kinds: ['GPU'], targets: { GPU: need(200) }, budgetWon: 800_000,
    productsByKind: { GPU: [...products.GPU!, fastest] } })
  assert.equal(options.bestWithinBudget.items[0].choice?.id, fastest.id)
  assert.equal(options.cheapestWithinBudget.items[0].choice?.id, products.GPU![0].id)
  assert.ok(!options.candidates.GPU?.some(p => p.id === products.GPU![2].id))
})

test('최종 구성은 교체 부품만 바꾸고 나머지 부품과 순서를 유지한다', () => {
  const result = plan({})
  const final = applyPlan(pc, result)
  assert.deepEqual(final.map((item) => item.type), ['CPU', 'MOTHERBOARD', 'RAM', 'GPU', 'STORAGE'])
  assert.equal(final[1].displayName, 'MSI B550M PRO-VDH')
  assert.equal(final[4].displayName, 'Samsung 980 1TB')
  assert.equal(final[2].displayName, 'Samsung DDR4-3200 32GB (2x16GB)')
  assert.equal(final[2].quantity, 2)
  assert.equal(final[2].specs.capacityBytes, 16 * GIB)
})

test('RAM 여러 개는 키트 하나로 바뀐다', () => {
  const after = withReplacedPart([...pc, part('RAM', 'DDR4-3200 8GB', { capacityBytes: 8 * GIB })], 'RAM', 'Kit 32GB (2x16GB)')
  assert.equal(after.filter((item) => item.type === 'RAM').length, 1)
})

test('게임 목표는 권장 사양과 목표 FPS로 부족한 부품을 정한다', () => {
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'], resolution: 'FHD', targetFps: 60 }
  const targets = planTargets(pc, goal)
  assert.equal(targets.GPU?.needed, true)
  assert.equal(targets.RAM?.needed, false)
  const low = gameTargetScore('GPU', pc, ['사이버펑크 2077'], 'FHD', 30)
  const high = gameTargetScore('GPU', pc, ['사이버펑크 2077'], 'FHD', 144)
  assert.ok(low !== null && high !== null && high > low)
})

test('작업 목표는 프로그램의 RAM·VRAM 기준으로 부족한 부품을 정한다', () => {
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro'], videoResolution: '8K' }
  const targets = planTargets(pc, goal)
  assert.equal(targets.RAM?.needed, true)
  assert.equal(targets.RAM?.minScore, 64)
})

test('호환성 검사에서 뺀 제품은 다음 후보로 바뀐다', () => {
  const first = plan({ kinds: ['GPU'] })
  const firstId = first.items[0].choice?.id
  assert.ok(firstId)
  const next = plan({ kinds: ['GPU'], excludedIds: [firstId] })
  assert.ok(next.items[0].choice && next.items[0].choice.id !== firstId)
})

test('교체 부품은 카탈로그 상품으로 연결되어 호환성 검사에 쓰인다', () => {
  const final = applyPlan(pc, plan({ kinds: ['GPU'] }))
  const gpu = final.find((item) => item.type === 'GPU')
  assert.equal(gpu?.matchStatus, 'MATCHED')
  assert.equal(gpu?.catalogProductId, 'Sapphire PULSE Radeon RX 7600 8GB')
  assert.equal(final.find((item) => item.type === 'CPU')?.catalogProductId, null)
})

test('3단계 진단에서 권장 사양 부족인 부품은 추천 플랜에서도 바꿀 대상이 된다', () => {
  // 게임 점수로는 충분하지만 공식 권장 예시(Blender 점수) 비교에서는 CPU 부족으로 나오는 구성
  const parts = [part('CPU', 'AMD Ryzen 5 7600'), part('GPU', 'GeForce RTX 4070')]
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'], resolution: 'FHD', targetFps: 60 }
  const targets = planTargets(parts, goal)
  assert.equal(targets.CPU?.needed, true)
  const result = buildUpgradePlan({ parts, targets, kinds: ['CPU'], priority: 'BUDGET', budgetWon: 800_000, cpuMetric: 'GAME',
    productsByKind: { CPU: [product('AMD Ryzen 7 7800X3D', 690_180), product('AMD Ryzen 5 5600', 150_000)] } })
  assert.equal(result.items[0].choice?.name, 'AMD Ryzen 7 7800X3D')
})

const optionInput = () => ({ parts: pc, productsByKind: products, kinds: ['CPU', 'GPU', 'RAM'] as ('CPU' | 'GPU' | 'RAM')[],
  targets: { GPU: need(200), CPU: need(60), RAM: need(32) }, budgetWon: 2_000_000, cpuMetric: 'GAME' as const })

test('동가·동용량 RAM은 장착한 모듈 수와 같은 제품, 그 다음 상품명 순으로 고른다', () => {
  const single = { ...product('Kingston ValueRAM DDR4-3200 32GB (1x32GB)', 356_000),
    specification: { moduleCount: 1, moduleCapacityBytes: 32 * GIB, memoryType: 'DDR4' } }
  const pair = { ...product('G.SKILL Ripjaws V DDR4-3200 32GB (2x16GB)', 356_000),
    specification: { moduleCount: 2, moduleCapacityBytes: 16 * GIB, memoryType: 'DDR4' } }
  const other = { ...pair, name: 'Kingston FURY Beast DDR4-3200 CL16 32GB (2x16GB)' }
  const choose = (parts: PartInput[], input: PricedProduct[]) => buildUpgradeOptions({
    ...optionInput(), parts, kinds: ['RAM'], targets: { RAM: need(32) },
    productsByKind: { RAM: input.map((item, i) => ({ ...item, id: String(i) })) },
  }).plans.BALANCED.items[0].choice
  for (const entries of [[single, other, pair], [pair, single, other]]) {
    assert.equal(choose(pc, entries)?.name, pair.name)
    const row = part('RAM', 'DDR4', { capacityBytes: 8 * GIB })
    assert.equal(choose([row, row], entries)?.name, pair.name)
    assert.equal(choose([part('RAM', 'DDR4', { capacityBytes: 16 * GIB })], entries)?.name, single.name)
  }
  assert.equal(choose(pc, [pair, { ...single, priceKrw: 355_999 }])?.name, single.name)
  assert.equal(choose(pc, [single, { ...pair, specification: { ...pair.specification, memoryType: 'DDR5' } }])?.name, single.name)
})

test('가격과 성능이 같으면 같은 GPU 중 상품명으로 결정하고 이름도 같으면 ID로 구분한다', () => {
  const early = { ...product('ASUS GeForce RTX 4060', 420_000), id: 'y' }
  const late = { ...product('MSI GeForce RTX 4060', 420_000), id: 'a' }
  const choose = (GPU: PricedProduct[]) => buildUpgradeOptions({
    ...optionInput(), kinds: ['GPU'], targets: { GPU: need(200) }, productsByKind: { GPU },
  }).plans.BALANCED.items[0].choice
  assert.equal(choose([late, { ...early, id: 'z' }, early])?.id, early.id)
  assert.equal(choose([early, { ...late, name: 'MSI GeForce RTX 4070' }])?.id, late.id)
})

test('추천 안 3개: 가성비는 가격 대비 성능이 가장 좋고, 추천·최고 성능 순으로 빨라진다', () => {
  const { plans } = buildUpgradeOptions(optionInput())
  const gain = (option: 'VALUE' | 'BALANCED' | 'BEST') => plans[option].items
    .reduce((sum, item) => sum + Math.log(Math.min(item.choice?.ratio ?? 1, item.kind === 'RAM' ? 1.25 : Infinity)), 0)
  const perWon = (option: 'VALUE' | 'BALANCED' | 'BEST') => gain(option) / plans[option].totalKrw
  assert.ok(perWon('VALUE') >= perWon('BALANCED') - 1e-12 && perWon('VALUE') >= perWon('BEST') - 1e-12)
  assert.ok(gain('BEST') >= gain('BALANCED') && gain('BALANCED') >= gain('VALUE'))
  for (const option of ['VALUE', 'BALANCED'] as const) assert.ok(plans[option].totalKrw <= 2_000_000)
  for (const option of ['VALUE', 'BALANCED', 'BEST'] as const) assert.equal(plans[option].reason, '부족한 부품을 모두 해결합니다.')
})

test('예산 안 최고 성능과 최고 성능 안이 같아도 추천 안을 더 느린 제품으로 낮추지 않는다', () => {
  const { plans, bestWithinBudget } = buildUpgradeOptions({ ...optionInput(), kinds: ['GPU'], targets: { GPU: need(200) },
    budgetWon: 1_000_000, productsByKind: { GPU: [
      product('Radeon RX 7600 8GB', 100_000), product('Radeon RX 7700 XT 12GB', 400_000), product('GeForce RTX 4070 12GB', 500_000),
    ] } })
  assert.equal(plans.VALUE.items[0].choice?.name, 'Radeon RX 7600 8GB')
  assert.equal(plans.BALANCED.items[0].choice?.name, 'GeForce RTX 4070 12GB')
  assert.equal(plans.BALANCED.items[0].choice?.id, bestWithinBudget.items[0].choice?.id)
  assert.equal(plans.BEST.items[0].choice?.id, plans.BALANCED.items[0].choice?.id)
})

test('안에서 부품을 다른 후보로 바꾸거나 유지하면 총액과 해결 여부를 다시 계산한다', () => {
  const options = buildUpgradeOptions(optionInput())
  const base = options.plans.VALUE
  const baseGpu = base.items.find((item) => item.kind === 'GPU')?.choice
  const other = options.candidates.GPU?.find((product) => product.id !== baseGpu?.id)
  assert.ok(baseGpu && other)
  const swapped = applyOverrides(base, { GPU: other.id }, options)
  assert.equal(swapped.custom, true)
  assert.equal(swapped.items.find((item) => item.kind === 'GPU')?.choice?.id, other.id)
  assert.equal(swapped.totalKrw, base.totalKrw - baseGpu.priceKrw + other.priceKrw)
  const kept = applyOverrides(base, { CPU: KEEP }, options)
  assert.equal(kept.items.find((item) => item.kind === 'CPU')?.choice, null)
  assert.equal(kept.reason, '부족한 부품 3개 중 2개 해결')
})

test('추천 RAM은 판매 키트 가격 한 번과 실제 모듈 2개·개당 용량으로 검사한다', () => {
  const result = plan({ kinds: ['RAM'] })
  const final = applyPlan(pc, result)
  const ram = final.find((item) => item.type === 'RAM')!
  assert.equal(result.totalKrw, 120_000)
  assert.equal(ram.quantity, 2)
  assert.equal(ram.specs.capacityBytes, 16 * GIB)
  const request = buildCompatibilityRequest(final.map((item, index) => ({ ...item, key: String(index), edited: false, persisted: false })))!
  assert.deepEqual(request.ram, [{ catalogProductId: ram.catalogProductId, quantity: 2 }])
})

test('목표 RAM 용량을 아직 못 채우면 성능 안은 예산 안에서 더 큰 용량을 고른다', () => {
  const ramProduct = (capacityGiB: number, priceKrw: number): PricedProduct => ({
    ...product(`DDR4 ${capacityGiB}GB`, priceKrw),
    specification: { memoryType: 'DDR4', moduleCount: 1, moduleCapacityBytes: capacityGiB * GIB },
  })
  const input: PlanInput = { ...optionInput(), kinds: ['RAM'], targets: { RAM: need(64) }, budgetWon: 300_000,
    productsByKind: { RAM: [ramProduct(32, 200_000), ramProduct(48, 300_000)] } }
  const options = buildUpgradeOptions(input)
  assert.equal(options.plans.BALANCED.items[0].choice?.score, 48)
  assert.equal(options.plans.BEST.items[0].choice?.score, 48)
  assert.equal(buildUpgradePlan({ ...input, priority: 'PERFORMANCE' }).items[0].choice?.score, 48)
  assert.equal(options.plans.BALANCED.items[0].meets, false)

  const enough = buildUpgradeOptions({ ...input, budgetWon: 600_000,
    productsByKind: { RAM: [ramProduct(64, 400_000), ramProduct(128, 600_000)] } })
  assert.equal(enough.plans.BALANCED.items[0].choice?.score, 64)
  assert.equal(enough.plans.BEST.items[0].choice?.score, 64)

  const unknown = buildUpgradeOptions({ ...input, parts: [part('RAM', 'DDR4')], targets: { RAM: need(64, null) } })
  assert.equal(unknown.plans.BALANCED.items[0].choice?.score, 48)
  assert.equal(unknown.plans.BALANCED.items[0].choice?.ratio, null)
})

test('이름만 32GB인 RAM은 모듈 개수·용량을 확정하거나 추천하지 않는다', () => {
  const result = plan({ kinds: ['RAM'], productsByKind: { RAM: [product('DDR4 32GB (2x16GB)', 50_000)] } })
  assert.equal(result.items[0].choice, null)
})

test('후보가 30개를 넘어도 저렴한 목표 충족 제품을 보존한다', () => {
  const result = plan({ kinds: ['RAM'], parts: [part('RAM', 'DDR4', { capacityBytes: GIB })],
    targets: { RAM: need(4) }, productsByKind: { RAM: Array.from({ length: 35 }, (_, index) => ({
      ...product(`DDR4 ${index + 4}GB`, (index + 1) * 10_000),
      specification: { moduleCount: 1, moduleCapacityBytes: (index + 4) * GIB, memoryType: 'DDR4' },
    })) } })
  assert.equal(result.totalKrw, 10_000)
})

test('작업 CPU 코어 부족은 후보의 확인된 코어 수로 해결 여부를 판정한다', () => {
  const parts = [part('CPU', 'Ryzen 5 5600', { cores: 4 }), ...pc.filter((item) => item.type !== 'CPU')]
  const targets = planTargets(parts, { ...defaultGoal(), purpose: 'CREATION', programs: ['Blender'] })
  const input = { kinds: ['CPU'] as const, parts, targets, cpuMetric: 'WORK' as const }
  const under = { ...product('Ryzen 9 5950X', 500_000), specification: { coreCount: 4 } }
  const unresolved = plan({ ...input, kinds: [...input.kinds], productsByKind: { CPU: [under] } })
  assert.equal(unresolved.items[0].choice, null)
  assert.equal(unresolved.items[0].note, '목표를 채우는 제품 없음')
  const result = plan({ ...input, kinds: [...input.kinds], productsByKind: { CPU: [{ ...under, specification: { coreCount: 16 } }] } })
  assert.equal(result.items[0].meets, true)
  assert.equal(applyPlan(parts, result).find((item) => item.type === 'CPU')?.specs.cores, 16)
})

test('성능 차이가 10% 미만이어도 VRAM 부족을 해결하는 제품을 남긴다', () => {
  const result = plan({ kinds: ['GPU'], parts: [part('GPU', 'GeForce GTX 1060 3GB', { vramBytes: 3 * GIB })],
    targets: { GPU: { minScore: 100, minVramGiB: 6, needed: true } }, productsByKind: { GPU: [
      { ...product('GeForce GTX 1060 6GB', 100_000), specification: { vramBytes: 6 * GIB } },
    ] } })
  assert.ok(result.items[0].choice)
  assert.equal(result.items[0].meets, true)
})

test('확인되지 않은 목표는 충분·해결로 표시하지 않는다', () => {
  const result = plan({ kinds: ['CPU'], productsByKind: {}, targets: {} })
  assert.doesNotMatch(result.reason, /이미 목표를 충족|모두 해결/)
})

test('현재 GPU 자료가 없으면 제품을 추천해도 지금 목표를 이미 충족했다고 단정하지 않는다', () => {
  const parts = [part('CPU', 'Ryzen 7 5800X3D', { cores: 8 }), part('GPU', '알 수 없는 GPU')]
  const targets = planTargets(parts, { ...defaultGoal(), purpose: 'CREATION', programs: ['Blender'] })
  assert.equal(targets.GPU?.needed, null)
  const options = buildUpgradeOptions({ parts, targets, kinds: ['CPU', 'GPU'], budgetWon: 800_000, cpuMetric: 'WORK',
    productsByKind: { GPU: [product('Radeon RX 7600 8GB', 200_000), product('GeForce RTX 4070 12GB', 300_000)] } })
  for (const result of Object.values(options.plans)) {
    assert.ok(result.items.some((item) => item.choice))
    assert.doesNotMatch(result.reason, /이미 충족|모두 해결/)
    assert.match(result.reason, /추가 확인/)
  }
  const custom = applyOverrides(options.plans.BALANCED, { GPU: 'Radeon RX 7600 8GB' }, options)
  assert.doesNotMatch(custom.reason, /이미 충족|모두 해결/)
  assert.match(custom.reason, /추가 확인/)
})

test('교체 대상 밖의 RAM 용량이 미확인이면 목표 전체를 이미 충족했다고 표시하지 않는다', () => {
  const parts = [part('CPU', 'Ryzen 7 5800X3D', { cores: 8 }), part('GPU', 'GeForce GTX 1070 Ti', { vramBytes: 8 * GIB })]
  const targets = planTargets(parts, { ...defaultGoal(), purpose: 'CREATION', programs: ['Blender'] })
  const input = { ...optionInput(), parts, kinds: ['CPU', 'GPU'] as ('CPU' | 'GPU')[], targets }
  assert.equal(targets.CPU?.needed, false)
  assert.equal(targets.GPU?.needed, false)
  assert.equal(targets.RAM?.needed, null)
  const options = buildUpgradeOptions(input)
  for (const result of Object.values(options.plans)) {
    assert.doesNotMatch(result.reason, /이미 충족/)
    assert.match(result.reason, /추가 확인/)
  }
  const known = buildUpgradeOptions({ ...input, targets: { ...input.targets, RAM: need(32, false) } })
  assert.match(known.plans.BALANCED.reason, /이미 충족/)
})

test('추천 CPU의 기준 충족 표시는 교체 후 공식 사양 진단과 모순되지 않는다', () => {
  const goal = { ...defaultGoal(), purpose: 'GAME' as const, games: ['사이버펑크 2077'] }
  const parts = [part('CPU', 'Ryzen 5 7600'), part('GPU', 'GeForce RTX 4070')]
  const result = plan({ parts, kinds: ['CPU'], targets: planTargets(parts, goal),
    productsByKind: { CPU: [product('Ryzen 7 7800X3D', 500_000)] } })
  const after = diagnoseGame(applyPlan(parts, result), GAME_REQUIREMENTS['사이버펑크 2077'])
  if (result.items[0].meets === true) assert.equal(after.recommended.checks.find((check) => check.label === 'CPU')?.verdict, 'PASS')
})

test('소켓 미확인·모바일 CPU는 임의의 데스크톱 CPU 추천으로 확정하지 않는다', () => {
  assert.equal(cpuSocket('AMD Ryzen 7 7840HS'), null)
  assert.equal(cpuSocket('Intel Core Ultra 7 258V'), null)
  assert.equal(cpuSocket('Ryzen Threadripper 3970X'), null)
  assert.equal(plan({ parts: [part('CPU', '알 수 없는 CPU')], kinds: ['CPU'] }).items[0].choice, null)
})

test('현재 CPU 점수가 미확인이어도 성능 우선은 후보 중 높은 점수를 고른다', () => {
  const result = plan({ priority: 'PERFORMANCE', budgetWon: 700_000, kinds: ['CPU'], cpuMetric: 'WORK',
    parts: [part('CPU', '수동 입력 CPU', { cores: 4 }), part('MOTHERBOARD', 'B550')],
    targets: { CPU: { ...need(null), minCores: 8 } }, productsByKind: { CPU: [
      { ...product('Ryzen 7 5800X3D', 300_000), specification: { coreCount: 8 } },
      { ...product('Ryzen 9 5950X', 500_000), specification: { coreCount: 16 } },
    ] } })
  assert.equal(result.items[0].choice?.name, 'Ryzen 9 5950X')
  assert.equal(result.items[0].choice?.ratio, null)
})

test('최고 성능 안은 예산의 1.5배까지 넘어도 가장 빠른 조합을 고르고, 가성비·추천은 예산 안에 둔다', () => {
  const { plans, bestWithinBudget } = buildUpgradeOptions({ ...optionInput(), kinds: ['GPU'], targets: { GPU: need(200) }, budgetWon: 700_000 })
  assert.ok(plans.VALUE.totalKrw <= 700_000 && plans.BALANCED.totalKrw <= 700_000)
  assert.ok(plans.BEST.totalKrw > 700_000 && plans.BEST.totalKrw <= 700_000 * 1.5)
  assert.ok((plans.BEST.items[0].choice?.score ?? 0) > (bestWithinBudget.items[0].choice?.score ?? 0))
  assert.ok(bestWithinBudget.totalKrw <= 700_000)
})

test('가격이 있는 장착 확인용 CPU도 자동 추천과 직접 교체 후보에서 제외한다', () => {
  const cpu = products.CPU![0]
  const reference = { ...cpu, id: 'model', priceKrw: 1, referenceOnly: true }
  const input: PlanInput = { ...optionInput(), kinds: ['CPU'], targets: { CPU: need(60) }, budgetWon: 600_000,
    productsByKind: { CPU: [reference, cpu] } }
  const options = buildUpgradeOptions(input)
  assert.equal(options.plans.BALANCED.items[0].choice?.id, cpu.id)
  assert.equal(options.cheapestFixKrw, cpu.priceKrw)
  assert.equal(options.reviews.CPU?.referenceOnly, 1)
  assert.equal(reviewDetails(options.reviews.CPU!), '장착 모델 확인용 1개')
  assert.equal(applyOverrides(options.plans.BALANCED, { CPU: reference.id }, options).custom, false)
  const alone = buildUpgradeOptions({ ...input, productsByKind: { CPU: [reference] } })
  assert.equal(alone.plans.BALANCED.totalKrw, 0)
  assert.equal(alone.cheapestFixKrw, null)
  assert.match(noCandidateReason('CPU', alone.reviews.CPU!), /장착 모델 확인용/)
})

test('양의 정수 원화 가격이 아닌 후보는 추천과 최저 비용에서 빠진다', () => {
  const gpu = products.GPU![0]
  const invalid = [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]
    .map((priceKrw, index) => ({ ...gpu, id: String(index), priceKrw }))
  const options = buildUpgradeOptions({ ...optionInput(), kinds: ['GPU'], targets: { GPU: need(200) },
    productsByKind: { GPU: [...invalid, gpu] } })
  assert.equal(options.reviews.GPU?.noPrice, invalid.length)
  assert.equal(options.reviews.GPU?.kept, 1)
  assert.equal(options.cheapestFixKrw, gpu.priceKrw)
})


test('플랫폼 소켓을 보드명·칩셋·소켓 제원에서 찾되 다른 모델명 일부를 칩셋으로 보지 않는다', () => {
  assert.equal(platform.currentSocket([part('MOTHERBOARD', 'MSI B550M PRO-VDH')]), 'AM4')
  assert.equal(platform.currentSocket([part('MOTHERBOARD', 'ASUS PRIME B760M-A D4')]), 'LGA1700')
  assert.equal(platform.currentSocket([part('MOTHERBOARD', 'B650I AORUS ULTRA')]), 'AM5')
  assert.equal(platform.currentSocket([part('MOTHERBOARD', '미확인', { chipset: 'AMD X670E' })]), 'AM5')
  assert.equal(platform.currentSocket([part('CPU', '미확인', { socketCode: 'LGA 1700' })]), 'LGA1700')
  assert.equal(platform.currentSocket([part('MOTHERBOARD', 'AB550M B550MXYZ')]), null)
  assert.equal(platform.cpuSocket('Intel(R) Core(TM) Ultra 7 265K'), 'LGA1851')
  assert.equal(platform.cpuSocket('AMD Ryzen 5 56000'), null)
})

test('플랫폼 CPU 판정은 서로 다른 소켓 근거가 있으면 순서와 관계없이 교체를 보류한다', () => {
  const conflicting = [part('CPU', 'AMD Ryzen 5 5600'), part('MOTHERBOARD', 'B650M')]
  const amd = { name: 'Ryzen 7 5800X3D' }
  for (const parts of [conflicting, [...conflicting].reverse(), [part('MOTHERBOARD', 'B550M', { socketCode: 'AM5' })],
    [part('MOTHERBOARD', 'B550M'), part('MOTHERBOARD', 'B760M')]]) {
    assert.equal(platform.currentSocket(parts), null)
    assert.equal(platform.platformMatch('CPU', parts, amd), 'CONFLICT_PC')
  }
  assert.equal(platform.platformMatch('CPU', [], amd), 'UNKNOWN_PC')
  assert.equal(platform.platformMatch('CPU', pc, amd), 'MATCH')
  assert.equal(platform.platformMatch('CPU', pc, { name: 'Ryzen 5 7600' }), 'MISMATCH')
  assert.equal(platform.platformMatch('CPU', pc, { name: '미확인' }), 'UNKNOWN_PRODUCT')
  assert.equal(platform.platformMatch('CPU', pc, { ...amd, specification: { socketCode: 'AM5' } }), 'UNKNOWN_PRODUCT')
  assert.equal(platform.platformMatch('GPU', conflicting, { name: 'RTX 5060' }), 'MATCH')
})

test('플랫폼 CPU 판정은 노트북 프로세서를 데스크톱 보드로 덮어쓰지 않는다', () => {
  for (const model of ['AMD Ryzen 9 7945HX3D', 'Intel Core i7-1165G7', 'Core Ultra 7 258V', 'Ryzen 7 7840HS']) {
    const parts = [part('CPU', model), part('MOTHERBOARD', 'B550M')]
    assert.equal(platform.currentSocket(parts), null)
    assert.equal(platform.platformMatch('CPU', parts, { name: 'Ryzen 7 5800X3D' }), 'UNSUPPORTED_PC')
  }
})

test('플랫폼 메모리는 수집한 SMBIOS 규격 코드가 있으면 부품 번호만 있는 RAM도 판정한다', () => {
  for (const [code, generation] of [[24, 3], [26, 4], [34, 5]]) {
    const parts = [part('RAM', '제조사 부품 번호', { smbiosMemoryType: code, capacityBytes: 8 * GIB }, 2)]
    assert.equal(platform.platformMatch('RAM', parts, { name: '32GB', specification: { memoryType: 'DDR' + generation } }), 'MATCH')
    assert.equal(platform.platformMatch('RAM', parts, { name: 'DDR-' + generation + ' 32GB' }), 'MATCH')
    assert.equal(platform.platformMatch('RAM', parts, { name: '다른 모듈 32GB' }), 'UNKNOWN_PRODUCT')
  }
  for (const code of [null, 0, 2, 999]) {
    const parts = [part('RAM', 'M378A1K43', { smbiosMemoryType: code, speedMhz: 3200 })]
    assert.equal(platform.platformMatch('RAM', parts, { name: 'DDR4' }), 'UNKNOWN_PC')
  }
})

test('플랫폼 메모리는 DDR 혼용·모듈 내부 충돌·보드와의 충돌을 미확인과 구분한다', () => {
  const board = part('MOTHERBOARD', 'PRIME B760M-A D4')
  const ram = part('RAM', 'DDR5-5600')
  assert.equal(platform.platformMatch('RAM', [board], { name: 'DDR4' }), 'MATCH')
  assert.equal(platform.platformMatch('RAM', [part('MOTHERBOARD', 'B760M-A')], { name: 'DDR4' }), 'UNKNOWN_PC')
  for (const parts of [[board, ram], [ram, part('RAM', 'DDR4')], [part('RAM', 'DDR4', { smbiosMemoryType: 34 })],
    [part('RAM', 'DDR4', { memoryType: 'DDR5' })]]) {
    assert.equal(platform.platformMatch('RAM', parts, { name: 'DDR4' }), 'CONFLICT_PC')
  }
  assert.equal(platform.platformMatch('RAM', pc, { name: 'DDR5' }), 'MISMATCH')
  assert.equal(platform.platformMatch('RAM', pc, { name: 'DDR5', specification: { memoryType: 'DDR4' } }), 'UNKNOWN_PRODUCT')
})

test('플랫폼 메모리는 LPDDR·그래픽 메모리·노트북 모듈을 일반 데스크톱 RAM으로 오인하지 않는다', () => {
  for (const name of ['LPDDR5X', 'LPDDR4', 'GDDR5', 'DDR50', 'DDR4 / DDR5', 'DDR5 SO-DIMM']) {
    assert.equal(platform.ddrGeneration(name), null)
  }
  assert.equal(platform.ddrGeneration('삼성 DDR4-3200 16GB'), 4)
  for (const code of [27, 28, 29, 30, 35]) {
    const parts = [part('RAM', '부품 번호', { smbiosMemoryType: code })]
    assert.equal(platform.platformMatch('RAM', parts, { name: 'DDR5' }), 'UNSUPPORTED_PC')
  }
  const laptop = part('RAM', 'DDR4', { moduleFormFactor: 'SO_DIMM' })
  assert.equal(platform.platformMatch('RAM', [laptop], { name: 'DDR4' }), 'UNSUPPORTED_PC')
  assert.equal(platform.platformMatch('RAM', pc, { name: 'LPDDR4' }), 'MISMATCH')
})

test('플랫폼 판정이 추천에 반영되어 수집한 8GiB 두 장의 규격과 맞는 32GiB 키트만 제안한다', () => {
  const module = (code: number): PartInput => ({
    ...part('RAM', 'M378A1K43', { capacityBytes: 8 * GIB, smbiosMemoryType: code }), source: 'AUTO',
  })
  const result = plan({ kinds: ['RAM'], parts: [module(26), module(26)] })
  assert.equal(result.items[0].choice?.name, 'Samsung DDR4-3200 32GB (2x16GB)')
  assert.equal(result.items[0].choice?.ratio, 2)
  const mixed = plan({ kinds: ['RAM'], parts: [module(26), module(34)] })
  assert.equal(mixed.items[0].choice, null)
})

test('Premiere의 선택한 해상도를 우선하고 여러 프로그램은 각 항목의 가장 높은 기준을 쓴다', () => {
  const parts = [part('CPU', 'Ryzen 5 5600', { cores: 6 }), part('RAM', 'DDR4', { capacityBytes: 8 * GIB }, 2),
    part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GIB })]
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro'], videoResolution: 'FHD' }
  const targets = planTargets(parts, goal)
  assert.equal(targets.CPU?.applicable, false)
  assert.equal(targets.GPU?.needed, false)
  assert.equal(targets.RAM?.needed, false)
  assert.equal(buildUpgradeOptions({ ...optionInput(), parts, targets }).hasUnknownTargets, false)
  const combined = planTargets(parts, { ...goal, programs: ['Premiere Pro', 'Blender'] })
  assert.deepEqual([combined.CPU?.minCores, combined.GPU?.minVramGiB, combined.RAM?.minScore], [8, 8, 32])
  assert.equal(combined.CPU?.needed, true)
  const missing = planTargets(parts.slice(1), { ...goal, programs: ['Blender'] })
  assert.equal(missing.CPU?.applicable, true)
  assert.equal(missing.CPU?.needed, null)
})

test('같은 구성의 메모리는 더 저렴한 키트 하나로 추천과 최저 비용을 계산한다', () => {
  const base = products.RAM![1]
  const input: PlanInput = { ...optionInput(), parts: [part('RAM', 'DDR5', { capacityBytes: 16 * GIB })],
    budgetWon: 920_000, kinds: ['RAM'], targets: { RAM: need(32) },
    productsByKind: { RAM: [
      { ...base, priceKrw: 939_000 },
      { ...base, id: 'other', priceKrw: 919_000 },
    ] } }
  const options = buildUpgradeOptions(input)
  assert.equal(options.plans.BALANCED.totalKrw, 919_000)
  assert.equal(options.plans.BALANCED.items[0].choice?.id, 'other')
  assert.equal(options.reviews.RAM?.withinBudget, 1)
  assert.equal(options.reviews.RAM?.alternatives, 1)
  const low = buildUpgradeOptions({ ...input, budgetWon: 500_000 })
  assert.equal(low.plans.BEST.totalKrw, 0)
  assert.equal(low.cheapestFixKrw, 919_000)
})

test('조회부터 최종 후보까지 탈락 사유는 상품당 하나로 집계한다', () => {
  const options = buildUpgradeOptions({ ...optionInput(), kinds: ['RAM'], counts: {
    RAM: { total: 8, noPrice: 1, noScore: 0, invalidKit: 1 },
  }, excludedIds: ['excluded'], productsByKind: { RAM: [
    ...products.RAM!, { ...products.RAM![0], id: 'excluded' },
    { ...products.RAM![0], id: 'duplicate', priceKrw: 200_000 },
    { ...products.RAM![0], id: 'small', specification: { moduleCount: 1, moduleCapacityBytes: 8 * GIB } },
    { ...products.RAM![0], id: 'missing', name: '모듈', specification: { moduleCount: 1, moduleCapacityBytes: 32 * GIB } },
  ] } })
  const review = options.reviews.RAM!
  for (const key of ['noPrice', 'invalidKit', 'MISMATCH', 'UNKNOWN_PRODUCT', 'noGain', 'excluded', 'alternatives', 'kept'] as const) {
    assert.equal(review[key], 1, key)
  }
  assert.equal(review.total, 8)
  assert.equal(applyOverrides(options.plans.BALANCED, { RAM: 'excluded' }, options).custom, false)
})

const leagueGoal: UpgradeGoal = { ...defaultGoal(), purpose: 'GAME', games: ['리그 오브 레전드'], targetFps: 240 }
function gamingPc(cpu: string, gpu: string) {
  return [part('CPU', cpu), part('GPU', gpu), part('RAM', 'DDR4', { capacityBytes: 32 * GIB })]
}

test('게임 권장 사양을 넘어도 CPU 상한 또는 GPU 상한이 목표 미만이면 해당 부품이 부족하다', () => {
  const limited = planTargets(gamingPc('Ryzen 5 5600', 'RTX 4060 8GB'), leagueGoal)
  assert.equal(limited.CPU?.needed, true)
  assert.deepEqual(limited.CPU?.cpuLimited, leagueGoal.games)
  const old = planTargets(gamingPc('Ryzen 7 7800X3D', 'GTX 1060 6GB'), leagueGoal)
  assert.equal(old.CPU?.needed, false)
  assert.equal(old.GPU?.needed, true)
})

test('경계 또는 한쪽 경계값만으로 목표를 증명할 수 없을 때는 보류한다', () => {
  const borderline = planTargets(gamingPc('Ryzen 7 7800X3D', 'GTX 1660 SUPER'), { ...leagueGoal, targetFps: 144 })
  assert.equal(borderline.GPU?.needed, null)
  const partial = planTargets(gamingPc('Ryzen 7 7800X3D', 'RTX 4070 12GB'),
    { ...leagueGoal, games: ['사이버펑크 2077'], targetFps: 144 })
  assert.equal(partial.GPU?.needed, null)
  assert.deepEqual(partial.GPU?.uncertain, ['사이버펑크 2077'])
})

test('벤치마크 점수가 올라도 선택한 4K의 예상 프레임 범위가 낮아지는 GPU는 제외한다', () => {
  const parts = gamingPc('Ryzen 7 7800X3D', 'RTX 3060 8GB')
  const targets = planTargets(parts, { ...leagueGoal, resolution: '4K', targetFps: 120 })
  const result = buildUpgradeOptions({ ...optionInput(), kinds: ['GPU'], parts, targets,
    productsByKind: { GPU: [product('RTX 4060 8GB', 200_000)] } })
  assert.equal(result.reviews.GPU?.regression, 1)
  assert.equal(result.candidates.GPU?.length, 0)
})

test('유지한 CPU의 한계로 목표를 못 채우는 GPU는 자동 구매하지 않고 직접 선택할 때 미달을 표시한다', () => {
  const parts = gamingPc('Ryzen 5 5600', 'GeForce GTX 1650')
  const goal: UpgradeGoal = { ...leagueGoal, resolution: '4K' }
  const targets = planTargets(parts, goal)
  const result = buildUpgradeOptions({ ...optionInput(), kinds: ['CPU', 'GPU'], parts, targets,
    productsByKind: { GPU: [product('Radeon RX 7600 8GB', 400_000)] } })
  assert.equal(targets.CPU?.needed, false)
  assert.equal(result.plans.BALANCED.totalKrw, 0)
  assert.equal(result.plans.BALANCED.gameVerdict, 'UNKNOWN')
  const plan = applyOverrides(result.plans.BALANCED, { GPU: 'Radeon RX 7600 8GB' }, result)
  assert.equal(plan.custom, true)
  assert.equal(plan.items.find((item) => item.kind === 'CPU')?.meets, false)
  assert.equal(plan.gameVerdict, 'FAIL')
  assert.equal(planTargets(applyPlan(parts, plan), goal).CPU?.needed, true)
  const kept = applyOverrides(plan, { GPU: KEEP }, result)
  assert.equal(kept.items.find((item) => item.kind === 'CPU')?.meets, true)
  assert.equal(kept.gameVerdict, 'UNKNOWN')
})

test('다른 GPU의 VRAM을 빌려 권장 사양을 통과시키지 않는다', () => {
  const fast = part('GPU', 'GeForce RTX 4070', { vramBytes: 4 * GIB })
  const slow = part('GPU', 'GeForce GTX 1070', { vramBytes: 8 * GIB })
  for (const parts of [[fast, slow], [slow, fast]]) {
    const game = GAME_REQUIREMENTS['사이버펑크 2077']
    const result = diagnoseGame(parts, game).recommended
    assert.equal(result.checks.find((row) => row.label === 'VRAM')?.verdict, 'FAIL')
    assert.equal(planTargets(parts, { ...leagueGoal, games: [game.name] }).GPU?.needed, true)
  }
})


test('LGA1200은 H410·B460에 11세대를 추천하지 않고 PRIME B460M-A R2.0의 H470을 구분한다', () => {
  const cpu = part('CPU', 'Intel Core i5-10400F')
  const next = { name: '11th Gen Intel(R) Core(TM) i5-11400F', specification: { socketCode: 'LGA1200' } }
  for (const board of [part('MOTHERBOARD', 'ASUS PRIME B460M-A'), part('MOTHERBOARD', 'H410M-K'),
    part('MOTHERBOARD', '모델 미확인', { chipset: 'Intel B460' })]) {
    assert.equal(platform.platformMatch('CPU', [cpu, board], next), 'MISMATCH')
    assert.equal(platform.platformMatch('CPU', [cpu, board], { name: 'Intel Core i7-10700F' }), 'MATCH')
    assert.equal(platform.platformMatch('CPU', [cpu, board], { name: 'LGA1200' }), 'UNKNOWN_PRODUCT')
  }
  const revision = part('MOTHERBOARD', 'ASUS PRIME B460M-A R2.0')
  assert.equal(platform.platformMatch('CPU', [cpu, revision], next), 'MATCH')
  const versioned = part('MOTHERBOARD', 'ASUS PRIME B460M-A', { revision: 'R2.0' })
  assert.equal(platform.platformMatch('CPU', [cpu, versioned], next), 'MATCH')
  assert.equal(platform.platformMatch('CPU', [cpu, part('MOTHERBOARD', 'MSI B560M PRO-VDH')], next), 'MATCH')
  assert.equal(platform.platformMatch('CPU', [cpu, part('MOTHERBOARD', 'H410M V2')], next), 'UNKNOWN_PC')
  assert.equal(platform.platformMatch('CPU', [cpu, part('MOTHERBOARD', 'B460M', { revision: '2' })], next), 'UNKNOWN_PC')
  assert.equal(platform.platformMatch('CPU', [cpu, { ...revision, specs: { chipset: 'B460' } }], next), 'CONFLICT_PC')
  assert.equal(platform.platformMatch('CPU', [cpu, part('MOTHERBOARD', '미상', { chipset: 'B460 / B560' })], next), 'CONFLICT_PC')
  assert.equal(platform.platformMatch('CPU', [cpu], next), 'UNKNOWN_PC')
})

test('LGA1200 추천 후보에서 11세대가 빨라도 원본 B460M-A에 맞지 않으면 제외한다', () => {
  const parts = [part('CPU', 'Intel Core i5-10400F'), part('MOTHERBOARD', 'ASUS PRIME B460M-A')]
  const productsByKind = { CPU: [product('Intel Core i5-11400F', 120_000), product('Intel Core i7-10700', 140_000)] }
  const result = plan({ kinds: ['CPU'], parts, productsByKind, targets: { CPU: need(43) } })
  assert.equal(result.items[0].choice?.name, 'Intel Core i7-10700')
})

test('보드 교체용 RAM 총량은 모듈별 수량을 반영하고 입력 행과 개별 용량을 보존한다', () => {
  const parts = [part('RAM', 'DDR4-3200 8GB', { capacityBytes: 8 * GIB }, 2),
    part('RAM', '부품 번호', { smbiosMemoryType: 26, capacityBytes: 16 * GIB }),
    part('STORAGE', 'SSD', { capacityBytes: 512 * GIB })]
  const before = structuredClone(parts)
  assert.deepEqual(installedMemory(parts), { generation: 4, quantity: 3, capacityBytes: 32 * GIB, status: 'KNOWN' })
  assert.deepEqual(parts, before)
})

test('보드 교체용 RAM 규격은 기존 보드나 다른 모듈만 보고 미확인 모듈까지 추측하지 않는다', () => {
  const board = part('MOTHERBOARD', 'ASUS PRIME B760M-A D4', { memoryType: 'DDR4' })
  const unknown = part('RAM', '모델명', { capacityBytes: 8 * GIB })
  const ddr4 = part('RAM', 'DDR4', { capacityBytes: 8 * GIB })
  assert.deepEqual(installedMemory([board]), { generation: null, quantity: null, capacityBytes: null, status: 'UNKNOWN' })
  assert.deepEqual(installedMemory([board, unknown]),
    { generation: null, quantity: 1, capacityBytes: 8 * GIB, status: 'UNKNOWN' })
  assert.equal(installedMemory([board, ddr4, unknown]).status, 'UNKNOWN')
  assert.equal(installedMemory([board, part('RAM', 'DDR5', { capacityBytes: 8 * GIB })]).status, 'CONFLICT')
  assert.equal(installedMemory([ddr4, part('RAM', 'DDR5')]).status, 'CONFLICT')
  assert.equal(installedMemory([part('RAM', 'DDR4', { smbiosMemoryType: 34 })]).status, 'CONFLICT')
  const unsupported: PartInput['specs'][] = [
    { memoryType: 'LPDDR5X' }, { smbiosMemoryType: 35 }, { moduleFormFactor: 'SODIMM' }, { bufferType: 'REGISTERED' },
  ]
  for (const fields of unsupported) {
    assert.equal(installedMemory([part('RAM', '모듈', { ...fields, capacityBytes: 8 * GIB })]).status, 'UNSUPPORTED')
  }
})

test('보드 교체용 RAM은 일부 용량 누락, 수량 오류, 정수 범위 초과 시 부분합을 총량으로 쓰지 않는다', () => {
  const first = part('RAM', 'DDR4', { capacityBytes: 8 * GIB })
  for (const capacityBytes of [0, null, 0.5, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(installedMemory([first, part('RAM', 'DDR4', { capacityBytes })]),
      { generation: 4, quantity: 2, capacityBytes: null, status: 'UNKNOWN' })
  }
  for (const quantity of [0, 1.5, 65]) {
    assert.deepEqual(installedMemory([{ ...first, quantity }]),
      { generation: 4, quantity: null, capacityBytes: null, status: 'UNKNOWN' })
  }
})

test('교체 보드는 DDR 세대와 DIMM 규격, 슬롯 수, 총량 한도를 모두 확인할 수 있어야 한다', () => {
  const board = { memoryType: 'DDR4', memoryFormFactor: 'DIMM', memorySlotCount: 2, maxMemoryBytes: 64 * GIB }
  assert.equal(boardFitsMemory(board, 4, 2, 64 * GIB), true)
  assert.equal(boardFitsMemory(board, 5, 2, 64 * GIB), false)
  assert.equal(boardFitsMemory(board, 4, 3, 64 * GIB), false)
  assert.equal(boardFitsMemory(board, 4, 2, 64 * GIB + 1), false)
  assert.equal(boardFitsMemory(board, 4, 0, 32 * GIB), false)
  assert.equal(boardFitsMemory(board, 4, 1, 0), false)
  for (const key of Object.keys(board)) assert.equal(boardFitsMemory({ ...board, [key]: null }, 4, 2, 32 * GIB), false)
  for (const memoryType of ['LPDDR4', 'DDR4 / DDR5', 'GDDR4']) {
    assert.equal(boardFitsMemory({ ...board, memoryType }, 4, 2, 32 * GIB), false)
  }
  assert.equal(boardFitsMemory({ ...board, memoryFormFactor: 'SO-DIMM' }, 4, 2, 32 * GIB), false)
})
