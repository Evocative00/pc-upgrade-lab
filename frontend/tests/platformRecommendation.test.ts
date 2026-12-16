import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput } from '../src/features/pc-scan/types.ts'
import { defaultGoal } from '../src/features/planner/plannerGoal.ts'
import { buildPlatformOptions, needsPlatformAlternative, type PlatformInput } from '../src/features/planner/platformRecommendation.ts'
import { checkPlatformBatch } from '../src/features/planner/platformCompatibility.ts'
import { buildUpgradeOptions, planTargets, type PricedProduct } from '../src/features/planner/upgradeRecommendation.ts'
import type { CompatibilityResult } from '../src/features/builder/compatibility.ts'

const GIB = 1024 ** 3
function part(type: PartInput['type'], displayName: string, specs: PartInput['specs'] = {}, quantity = 1): PartInput {
  return { type, displayName, specs, quantity, rawName: null, source: 'MANUAL', catalogProductId: null, matchStatus: 'UNMATCHED' }
}
function product(name: string, priceKrw: number, specification: PricedProduct['specification']): PricedProduct {
  return { name, id: name, priceKrw, specification }
}
const cpu = product('Core i5-14600KF', 348_680, { socketCode: 'LGA1700', coreCount: 14, hasIntegratedGraphics: false })
const board = (name: string, price: number, memorySlotCount: number, memoryType = 'DDR4') =>
  product(name, price, { socketCode: 'LGA1700', memoryType, memorySlotCount, memoryFormFactor: 'DIMM', maxMemoryBytes: 128 * GIB })
const twoSlots = board('ASUS PRIME H610M-K D4', 77_400, 2)
const fourSlots = board('MSI PRO B760M-P DDR4', 125_090, 4)
const ddr5Board = board('B760 DDR5', 141_000, 4, 'DDR5')
const kit = product('DDR5 32GB', 939_000, { memoryType: 'DDR5', moduleFormFactor: 'DIMM', moduleCount: 2, moduleCapacityBytes: 16 * GIB })
const graphics = product('GeForce RTX 4070 12GB', 500_000, { vramBytes: 12 * GIB })
function fixture(quantity = 2): PlatformInput {
  return {
    parts: [part('CPU', 'Core i5-10400F', { cores: 6 }), part('MOTHERBOARD', 'ASUS PRIME B460M-A'),
      part('RAM', 'CMK', { smbiosMemoryType: 26, capacityBytes: 32 * GIB / quantity }, quantity),
      part('GPU', 'GeForce RTX 4070', { vramBytes: 12 * GIB }), part('STORAGE', '기존 SSD')],
    goal: { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'] },
    boards: [twoSlots, fourSlots, ddr5Board], products: { CPU: [cpu], GPU: [graphics], RAM: [kit] },
  }
}

test('오버워치 2에서 CPU 한계보다 목표가 높고 기존 보드로 해결할 수 없을 때만 보드 대안을 연다', () => {
  const input = fixture()
  input.parts[3] = part('GPU', 'GeForce RTX 4090', { vramBytes: 24 * GIB })
  for (const targetFps of [120, 144, 240] as const) {
    const goal = { ...input.goal, games: ['오버워치 2'], targetFps }
    const options = buildUpgradeOptions({ parts: input.parts, productsByKind: input.products,
      targets: planTargets(input.parts, goal), cpuMetric: 'GAME', kinds: ['CPU'], budgetWon: goal.budgetWon })
    assert.equal(needsPlatformAlternative(input.parts, goal, options), targetFps === 240)
    const { candidates } = buildPlatformOptions({ ...input, goal })
    if (targetFps !== 240) assert.equal(candidates.length, 0)
    else {
      assert.equal(candidates[0].cpu.id, cpu.id)
      assert.equal(candidates[0].ram, null)
      assert.equal(candidates[0].uncertain, false)
    }
  }
})

test('현 보드에서 CPU 목표를 해결할 수 있을 때는 별도 교체 경로를 열지 않는다', () => {
  const { goal, products, parts } = fixture()
  const compare = (pc: PartInput[]) => buildUpgradeOptions({ parts: pc, productsByKind: products, targets: planTargets(pc, goal),
    cpuMetric: 'GAME', kinds: ['CPU'], budgetWon: goal.budgetWon })
  assert.equal(needsPlatformAlternative(parts, goal, compare(parts)), true)
  const current = [part('CPU', 'Intel Core i3-12100F'), part('MOTHERBOARD', twoSlots.name), ...parts.slice(2)]
  assert.equal(needsPlatformAlternative(current, goal, compare(current)), false)
  const enough = [part('CPU', cpu.name), ...current.slice(1)]
  assert.equal(needsPlatformAlternative(enough, goal, compare(enough)), false)
  assert.equal(buildPlatformOptions({ ...fixture(), parts: enough }).candidates.length, 0)
})

test('동일한 32GB도 모듈 두 개와 네 개에 맞는 보드를 구분하고 원본과 저장장치를 보존한다', () => {
  for (const [count, first, total] of [[2, twoSlots, 426_080], [4, fourSlots, 473_770]] as const) {
    const input = fixture(count)
    const original = structuredClone(input)
    const result = buildPlatformOptions(input)
    const top = result.candidates[0]
    assert.equal(top.board.id, first.id)
    assert.equal(top.totalKrw, total)
    assert.equal(top.ram, null)
    assert.equal(top.parts[2], input.parts[2])
    assert.equal(top.parts[4], input.parts[4])
    assert.deepEqual(top.parts.map((part) => part.type), input.parts.map((part) => part.type))
    assert.equal(top.parts[0].catalogProductId, cpu.id)
    assert.equal(top.parts[1].catalogProductId, first.id)
    assert.equal(planTargets(top.parts, input.goal).CPU?.needed, false)
    assert.deepEqual(input, original)
  }
})

test('다른 DDR 세대는 키트 한 개를 합산하고 예산 1원 차이도 반영한다', () => {
  const input = { ...fixture(), boards: [ddr5Board] }
  const over = buildPlatformOptions(input)
  assert.deepEqual(over.candidates, [])
  assert.equal(over.lowestKrw, 1_428_680)
  input.goal.budgetWon = 1_428_679
  assert.equal(buildPlatformOptions(input).candidates.length, 0)
  input.goal.budgetWon++
  const [top] = buildPlatformOptions(input).candidates
  assert.equal(top.ram?.id, kit.id)
  assert.equal(top.totalKrw, 1_428_680)
  assert.equal(top.parts[2].quantity, 2)
  assert.equal(top.parts[2].specs.capacityBytes, 16 * GIB)
  assert.equal(top.parts[2].specs.memoryType, 'DDR5')
})

test('보드 교체 시 호환되는 동가 키트에서 기존 모듈 수와 상품명을 먼저 보고 보드도 동가이면 이름으로 고른다', () => {
  const input = fixture()
  input.goal.budgetWon = 1_500_000
  const single = { ...kit, id: 'a', name: 'A DDR5 32GB',
    specification: { ...kit.specification, moduleCount: 1, moduleCapacityBytes: 32 * GIB } }
  const pair = { ...kit, id: 'z', name: 'B DDR5 32GB' }
  const other = { ...kit, id: 'b', name: 'C DDR5 32GB' }
  const first = { ...ddr5Board, id: 'last', name: 'ASUS B760 DDR5' }
  const second = { ...ddr5Board, id: 'first', name: 'MSI B760 DDR5' }
  const choose = (RAM: PricedProduct[], boards = [second, first]) =>
    buildPlatformOptions({ ...input, boards, products: { ...input.products, RAM } }).candidates[0]
  for (const items of [[single, other, pair], [pair, single, other]]) {
    const top = choose(items)
    assert.equal(top.board.id, first.id)
    assert.equal(top.ram?.id, pair.id)
    assert.equal(top.totalKrw, 1_428_680)
  }
  assert.equal(choose([pair, { ...single, priceKrw: single.priceKrw - 1 }]).ram?.id, single.id)
  const oneSlot = { ...first, specification: { ...first.specification, memorySlotCount: 1 } }
  assert.equal(choose([pair, single], [oneSlot]).ram?.id, single.id)
})

test('성능을 높일 수 없는 CPU나 근거가 없는 보드, 설치 참조, 제외 제품, 부족한 키트는 배제한다', () => {
  const input = fixture()
  input.goal.budgetWon = 3_000_000
  const invalid: PlatformInput[] = [
    { ...input, boards: [{ ...twoSlots, specification: { socketCode: 'LGA1700' } }] },
    { ...input, products: { CPU: [{ ...cpu, referenceOnly: true }] } },
    { ...input, products: { CPU: [{ ...cpu, name: 'Core i3-12100F' }] } },
    { ...input, products: { CPU: [{ ...cpu, priceKrw: 0 }] } },
    { ...input, products: { CPU: [{ ...cpu, specification: { socketCode: 'AM5' } }] } },
    { ...input, excludedIds: input.boards.map((product) => product.id) },
    { ...input, boards: [ddr5Board], products: { CPU: [cpu], RAM: [{ ...kit, specification: { ...kit.specification, moduleCount: 1 } }] } },
    { ...input, parts: [...input.parts, part('RAM', 'DDR5', { capacityBytes: 8 * GIB })] },
    { ...input, parts: input.parts.filter((part) => part.type !== 'RAM') },
    { ...input, parts: input.parts.filter((part) => part.type !== 'GPU') },
  ]
  for (const example of invalid) assert.equal(buildPlatformOptions(example).candidates.length, 0)
})

test('장착 모델만 조회되면 메인보드 교체로 유도하지 않고 최저 비용 계산에서도 제외한다', () => {
  const { parts, goal } = fixture()
  const products = { CPU: [{ ...cpu, referenceOnly: true }] }
  const options = buildUpgradeOptions({ parts, productsByKind: products, targets: planTargets(parts, goal),
    cpuMetric: 'GAME', kinds: ['CPU'], budgetWon: goal.budgetWon })
  assert.equal(needsPlatformAlternative(parts, goal, options), false)
  assert.equal(buildPlatformOptions({ ...fixture(), products }).lowestKrw, null)
  const boards = [{ ...twoSlots, referenceOnly: true }, fourSlots]
  const result = buildPlatformOptions({ ...fixture(), boards })
  assert.equal(result.lowestKrw, cpu.priceKrw + fourSlots.priceKrw)
  assert.deepEqual(result.candidates.map(p => p.board.id), [fourSlots.id])
})

test('GPU도 부족하면 교체비를 합산하고 GPU를 빼서 예산을 맞추지 않는다', () => {
  const input = fixture()
  input.parts[3] = part('GPU', 'GeForce GTX 1660 SUPER', { vramBytes: 6 * GIB })
  const initial = buildPlatformOptions(input)
  assert.equal(initial.lowestKrw, 926_080)
  assert.deepEqual(initial.candidates, [])
  input.goal.budgetWon = 1_000_000
  const [top] = buildPlatformOptions(input).candidates
  assert.equal(top.gpu?.id, graphics.id)
  assert.equal(top.parts[3].catalogProductId, graphics.id)
  assert.ok(Object.values(planTargets(top.parts, input.goal)).every((target) => target.needed === false))
  assert.equal(buildPlatformOptions({ ...input, products: { CPU: [cpu] } }).candidates.length, 0)
})

test('내장 그래픽 교체 시 이전 CPU의 VRAM 정보를 새 구성에 넘기지 않는다', () => {
  const input = fixture()
  input.goal = { ...defaultGoal(), purpose: 'CREATION', programs: ['Blender'] }
  input.parts[0] = part('CPU', 'Core i5-10400', { cores: 6 })
  input.parts[3] = part('GPU', 'Intel UHD Graphics 630')
  assert.equal(buildPlatformOptions(input).candidates.length, 0)
  input.products.CPU = [product('Core i5-14600K', 370_000, {
    socketCode: 'LGA1700', coreCount: 14, hasIntegratedGraphics: true, integratedGraphicsModel: 'Intel UHD Graphics 770',
  })]
  const [candidate] = buildPlatformOptions(input).candidates
  assert.equal(candidate.integratedGraphics, 'Intel UHD Graphics 770')
  assert.equal(candidate.parts[3].displayName, candidate.integratedGraphics)
  assert.equal(candidate.parts[3].catalogProductId, null)
  assert.equal(candidate.uncertain, true)
  input.parts[3].specs.vramBytes = 8 * GIB
  assert.equal(buildPlatformOptions(input).candidates.length, 0)
})

test('내장·외장 동시 수집은 외장 한 장을 유지하고 외장 두 장은 임의로 제거하지 않는다', () => {
  const input = fixture()
  input.parts[0] = part('CPU', 'Core i5-10400', { cores: 6 })
  input.parts.unshift(part('GPU', 'Intel(R) UHD Graphics 630'))
  const [candidate] = buildPlatformOptions(input).candidates
  assert.deepEqual(candidate.parts.filter((p) => p.type === 'GPU'), [input.parts[4]])
  assert.equal(candidate.integratedGraphics, null)
  assert.equal(candidate.totalKrw, 426_080)
  assert.equal(input.parts.length, 6)
  input.parts[0] = part('GPU', 'GeForce GTX 1660 SUPER')
  assert.equal(buildPlatformOptions(input).candidates.length, 0)
})

const compatible: CompatibilityResult = { status: 'NEEDS_CHECK', checks: [
  { code: 'CPU_SOCKET', status: 'COMPATIBLE', message: '소켓 일치', affectedFields: ['cpuProductId', 'motherboardProductId'] },
  { code: 'CPU_BIOS', status: 'NEEDS_CHECK', message: 'BIOS 확인', affectedFields: ['motherboardProductId'] },
] }
const rejected: CompatibilityResult = { status: 'INCOMPATIBLE', checks: [
  { code: 'CPU_SOCKET', status: 'INCOMPATIBLE', message: '비호환 조합', affectedFields: ['cpuProductId', 'motherboardProductId'] },
] }

test('비호환인 조합만 건너뛰고 동일 CPU의 다른 보드와 조건부 BIOS를 보존한다', async () => {
  const { candidates } = buildPlatformOptions(fixture())
  const seen: (string | null)[] = []
  const batch = await checkPlatformBatch(candidates, 0, new AbortController().signal, async (request) => {
    assert.equal(request.cpuProductId, cpu.id)
    assert.deepEqual(request.ram, [{ catalogProductId: null, quantity: 2 }])
    seen.push(request.motherboardProductId)
    return request.motherboardProductId === twoSlots.id ? rejected : compatible
  })
  assert.deepEqual(seen, [twoSlots.id, fourSlots.id])
  assert.equal(batch.selection?.candidate.board.id, fourSlots.id)
  assert.equal(batch.selection?.result.status, 'NEEDS_CHECK')
  assert.deepEqual(batch.rejected, ['비호환 조합'])
})

test('한 번에 최대 세 조합을 검사하고 오류·취소 시 후속 조합을 추천하지 않는다', async () => {
  const boards = Array.from({ length: 5 }, (_, i) => ({ ...twoSlots, id: 'board' + i }))
  const { candidates } = buildPlatformOptions({ ...fixture(), boards })
  const controller = new AbortController()
  const first = await checkPlatformBatch(candidates, 0, controller.signal, async () => rejected)
  assert.equal(first.next, 3)
  assert.equal(first.selection, null)
  const next = await checkPlatformBatch(candidates, first.next, controller.signal, async () => compatible)
  assert.equal(next.selection?.candidate.board.id, 'board3')
  await assert.rejects(checkPlatformBatch(candidates, 0, controller.signal, async () => { throw new Error('조회 실패') }), /조회 실패/)
  await assert.rejects(checkPlatformBatch(candidates, 0, controller.signal, async () => ({ status: 'COMPATIBLE', checks: [] })), /소켓/)
  await assert.rejects(checkPlatformBatch(candidates, 0, controller.signal, async () => {
    controller.abort()
    return compatible
  }), { name: 'AbortError' })
})
