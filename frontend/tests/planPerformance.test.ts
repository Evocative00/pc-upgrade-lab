import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput, PartType } from '../src/features/pc-scan/types.ts'
import { assessPerformance } from '../src/features/planner/planPerformance.ts'
import { defaultGoal, type UpgradeGoal } from '../src/features/planner/plannerGoal.ts'
import { buildPlatformOptions } from '../src/features/planner/platformRecommendation.ts'
import {
  applyOverrides, applyPlan, buildUpgradeOptions, KEEP, planSelection, planTargets, type PricedProduct,
} from '../src/features/planner/upgradeRecommendation.ts'

const GiB = 1024 ** 3
function part(type: PartType, displayName: string, specs: PartInput['specs'] = {}, quantity = 1): PartInput {
  return { type, displayName, specs, quantity, source: 'MANUAL', rawName: null, matchStatus: 'UNMATCHED', catalogProductId: null }
}
const game = (...games: string[]): UpgradeGoal => ({ ...defaultGoal(), purpose: 'GAME', games })
const work = (...programs: string[]): UpgradeGoal => ({ ...defaultGoal(), purpose: 'CREATION', programs })
const cpu = part('CPU', 'Ryzen 7 9800X3D', { cores: 8 })
const gpu = part('GPU', 'GeForce RTX 4070', { vramBytes: 12 * GiB })
const ram = part('RAM', 'DDR5', { capacityBytes: 16 * GiB }, 2)
const desktop = [cpu, gpu, ram]
const cyberpunk = '사이버펑크 2077'
const league = '리그 오브 레전드'
const overwatch = '오버워치 2'
const am4Cpu = part('CPU', 'Ryzen 5 5600', { cores: 6 })
const ddr4 = part('RAM', 'DDR4', { capacityBytes: 8 * GiB }, 2)

function product(name: string, specification: PricedProduct['specification']): PricedProduct {
  return { name, id: name, specification, priceKind: 'PAST', priceKrw: 200_000, priceSource: null, priceUrl: null }
}

test('게임별 권장 사양과 프레임이 모두 확인되어야 전체 목표 충족으로 표시한다', () => {
  const all = assessPerformance(desktop, game(league, cyberpunk))
  assert.equal(all.tone, 'good')
  assert.match(all.detail, /리그 오브 레전드.*사이버펑크 2077.*FHD 60 FPS/)
  const mixed = assessPerformance(desktop, game(league, '직접 입력 게임'))
  assert.equal(mixed.tone, 'caution')
  assert.match(mixed.detail, /직접 입력 게임.*자료 없음/)
  assert.equal(assessPerformance(desktop, game('직접 입력 게임')).tone, 'neutral')
  assert.equal(assessPerformance(desktop, game('constructor')).tone, 'neutral')
})

test('미달 게임을 먼저 알리고 자료 없는 게임도 함께 표시한다', () => {
  const result = assessPerformance([cpu, gpu, part('RAM', 'DDR5', { capacityBytes: 8 * GiB })],
    game('미지원 게임', league, cyberpunk))
  assert.equal(result.tone, 'danger')
  assert.match(result.detail, /^사이버펑크 2077.*RAM 부족.*미지원 게임/)
  assert.doesNotMatch(result.detail, /리그 오브 레전드/)
})

test('FPS 경계와 해상도 추정 불가는 미달이나 충족으로 단정하지 않는다', () => {
  const borderline = assessPerformance(desktop, { ...game(cyberpunk), targetFps: 120 })
  assert.equal(borderline.tone, 'caution')
  assert.match(borderline.detail, /120 FPS 경계/)
  const unknown = assessPerformance([cpu, part('GPU', 'GeForce GTX 1660 SUPER'), ram],
    { ...game(league), resolution: '4K' })
  assert.equal(unknown.tone, 'caution')
  assert.match(unknown.detail, /FPS 확인 불가/)
})

test('권장 사양을 넘더라도 CPU 때문에 목표 FPS에 못 미치면 미달 사유를 알린다', () => {
  const result = assessPerformance([part('CPU', 'Ryzen 5 5600'), gpu, ram], { ...game(league), targetFps: 240 })
  assert.equal(result.tone, 'danger')
  assert.match(result.detail, /CPU.*240 FPS 미달/)
})

test('게임에서 그래픽카드 점수가 높아도 VRAM이 부족하면 미달이다', () => {
  const result = assessPerformance([cpu, part('GPU', 'GeForce RTX 4070', { vramBytes: 4 * GiB }), ram], game(cyberpunk))
  assert.equal(result.tone, 'danger')
  assert.match(result.detail, /VRAM 부족/)
})

test('배틀그라운드 권장 사양과 목표 FPS가 확인된 RTX 4060은 현재 구성을 유지한다', () => {
  const parts = [cpu, part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GiB }), ram]
  const goal = game('배틀그라운드')
  const targets = planTargets(parts, goal)
  assert.equal(targets.GPU?.needed, false)
  assert.equal(planSelection(targets).satisfied, true)
  assert.equal(assessPerformance(parts, goal).tone, 'good')
  const mixed = assessPerformance(parts, game('배틀그라운드', '미지원 게임'))
  assert.equal(mixed.tone, 'caution')
  assert.match(mixed.detail, /미지원 게임.*자료 없음/)
  assert.doesNotMatch(mixed.detail, /VRAM/)
  const missingRam = assessPerformance(parts.slice(0, 2), goal)
  assert.equal(missingRam.tone, 'caution')
  assert.match(missingRam.detail, /· RAM 확인 필요/)
})

test('배틀그라운드 GPU 교체 후보와 실제 교체 후의 목표 판정이 일치한다', () => {
  const parts = [cpu, part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GiB }), ram]
  const goal = game('배틀그라운드')
  const targets = planTargets(parts, goal)
  const { selected } = planSelection(targets)
  assert.deepEqual(selected, ['GPU'])
  const card = product('GeForce RTX 4060', { vramBytes: 8 * GiB })
  const plan = buildUpgradeOptions({ parts, targets, kinds: selected, productsByKind: { GPU: [card] },
    budgetWon: goal.budgetWon, cpuMetric: 'GAME' }).plans.BALANCED
  assert.equal(plan.items[0]?.choice?.id, card.id)
  assert.equal(plan.gameVerdict, 'PASS')
  assert.equal(assessPerformance(applyPlan(parts, plan), goal).tone, 'good')
})

test('배틀그라운드 VRAM 확인 후에도 FPS 측정 자료 누락과 경계, 미달은 별도로 판정한다', () => {
  const goal = game('배틀그라운드')
  const unknown = assessPerformance([cpu, part('GPU', 'GeForce GTX 1060 6GB'), ram], { ...goal, resolution: '4K' })
  assert.equal(unknown.tone, 'caution')
  assert.match(unknown.detail, /FPS 확인 불가/)
  assert.doesNotMatch(unknown.detail, /VRAM/)
  const parts = [cpu, part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GiB }), ram]
  const borderline = assessPerformance(parts, { ...goal, targetFps: 144 })
  assert.equal(borderline.tone, 'caution')
  assert.match(borderline.detail, /144 FPS 경계/)
  const failed = assessPerformance(parts, { ...goal, targetFps: 240 })
  assert.equal(failed.tone, 'danger')
  assert.match(failed.detail, /240 FPS 미달/)
})

test('오버워치 2에서 CPU와 목표 FPS를 추정할 수 있으면 현재 구성을 유지하고 공식 권장 사양 충족으로 단정하지 않는다', () => {
  const goal = game(overwatch)
  for (const name of ['GeForce RTX 4060', 'Radeon RX 7600']) {
    const parts = [am4Cpu, part('GPU', name, { vramBytes: 8 * GiB }), ddr4]
    const targets = planTargets(parts, goal)
    assert.equal(targets.CPU?.needed, false, name)
    assert.equal(planSelection(targets).satisfied, true, name)
    const result = assessPerformance(parts, goal)
    assert.equal(result.tone, 'good', name)
    assert.match(result.detail, /오버워치 2.*60\s*FPS/i)
    assert.doesNotMatch(result.detail, /권장 사양과.*충족/)
  }
})

test('오버워치 2에서 CPU 또는 GPU만 교체한 플랜과 직접 유지로 되돌린 구성의 목표를 각각 다시 평가한다', () => {
  const cases = [
    { kind: 'CPU', targetFps: 240, graphics: 'GeForce RTX 4090',
      next: product('Ryzen 7 5800X3D', { socketCode: 'AM4', coreCount: 8 }) },
    { kind: 'GPU', targetFps: 144, graphics: 'GeForce GTX 1660 SUPER',
      next: product('GeForce RTX 4070', { vramBytes: 12 * GiB }) },
  ] as const
  for (const { kind, targetFps, graphics, next } of cases) {
    const parts = [am4Cpu, part('GPU', graphics), ddr4]
    const goal = { ...game(overwatch), targetFps }
    const targets = planTargets(parts, goal)
    const { selected } = planSelection(targets)
    assert.deepEqual(selected, [kind])
    const options = buildUpgradeOptions({ parts, targets, kinds: selected, productsByKind: { [kind]: [next] },
      budgetWon: goal.budgetWon, cpuMetric: 'GAME' })
    const plan = options.plans.BALANCED
    assert.equal(plan.items[0]?.choice?.id, next.id, kind)
    assert.equal(plan.gameVerdict, 'PASS', kind)
    assert.equal(assessPerformance(applyPlan(parts, plan), goal).tone, 'good', kind)
    const keep = applyOverrides(plan, { [kind]: KEEP }, options)
    assert.equal(keep.gameVerdict, 'FAIL', kind)
    assert.equal(assessPerformance(applyPlan(parts, keep), goal).tone, 'danger', kind)
  }
})

test('오버워치 2 해상도 자료가 빠지면 새 GPU에서 CPU 미달까지 드러나는 경우에만 두 부품을 함께 고른다', () => {
  const parts = [am4Cpu, part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GiB }), ddr4]
  const replacement = product('Ryzen 7 5800X3D', { socketCode: 'AM4', coreCount: 8 })
  const graphics = product('GeForce RTX 4090', { vramBytes: 24 * GiB })
  const compare = (targetFps: 120 | 240, available: boolean) => {
    const goal = { ...game(overwatch), resolution: 'QHD' as const, targetFps }
    const targets = planTargets(parts, goal)
    assert.equal(targets.CPU?.needed, null)
    const { selected } = planSelection(targets)
    const options = buildUpgradeOptions({ parts, targets, kinds: selected, budgetWon: goal.budgetWon, cpuMetric: 'GAME',
      productsByKind: { CPU: [replacement], GPU: available ? [graphics] : [] } })
    const plan = options.plans.BALANCED
    assert.equal(plan.gameVerdict, available ? 'PASS' : 'UNKNOWN')
    return plan.items.flatMap(item => item.choice ? [item.kind] : [])
  }
  assert.deepEqual(compare(120, true), ['GPU'])
  assert.deepEqual(compare(240, true), ['CPU', 'GPU'])
  assert.deepEqual(compare(240, false), [])
})

test('오버워치 2의 CPU 추정이 다른 게임의 CPU 부족이나 진단 자료 누락을 덮지 않는다', () => {
  const parts = [am4Cpu, gpu, ddr4]
  const mixed = game(overwatch, cyberpunk)
  assert.equal(planTargets(parts, mixed).CPU?.needed, true)
  const failed = assessPerformance(parts, mixed)
  assert.equal(failed.tone, 'danger')
  assert.match(failed.detail, /사이버펑크 2077.*CPU 부족/)
  assert.doesNotMatch(failed.detail, /오버워치 2.*CPU 확인 필요/)
  const unsupported = assessPerformance(parts, game(overwatch, '미지원 게임'))
  assert.equal(unsupported.tone, 'caution')
  assert.match(unsupported.detail, /미지원 게임.*자료 없음/)
})

test('오버워치 2에서 미상 CPU, FPS 경계, 해상도 자료 누락은 목표 충족으로 처리하지 않는다', () => {
  const goal = game(overwatch)
  const cases = [
    { parts: [part('CPU', 'Ryzen 5 9999'), gpu, ddr4], goal, reason: /CPU/ },
    { parts: [am4Cpu, part('GPU', 'GeForce RTX 4060'), ddr4], goal: { ...goal, targetFps: 144 }, reason: /144 FPS 경계/ },
    { parts: [am4Cpu, part('GPU', 'GeForce GTX 1660 SUPER'), ddr4], goal: { ...goal, resolution: '4K' }, reason: /FPS 확인 불가/ },
  ] satisfies { parts: PartInput[]; goal: UpgradeGoal; reason: RegExp }[]
  for (const { parts, goal: target, reason } of cases) {
    assert.equal(planSelection(planTargets(parts, target)).satisfied, false)
    const result = assessPerformance(parts, target)
    assert.equal(result.tone, 'caution')
    assert.match(result.detail, reason)
  }
})

test('보드 대안도 실제 교체된 구성과 사용자가 선택한 전체 게임으로 평가한다', () => {
  const parts = [part('CPU', 'Intel Core i5-10400F', { cores: 6 }), gpu,
    part('RAM', 'DDR4', { capacityBytes: 16 * GiB }, 2)]
  const goal = game(cyberpunk)
  const { candidates } = buildPlatformOptions({
    parts, goal, products: { CPU: [product('Intel Core i5-14600KF', { socketCode: 'LGA1700', coreCount: 14 })] },
    boards: [product('ASUS PRIME H610M-K D4', { socketCode: 'LGA1700', memoryType: 'DDR4',
      memoryFormFactor: 'DIMM', memorySlotCount: 2, maxMemoryBytes: 64 * GiB })],
  })
  assert.equal(assessPerformance(parts, goal).tone, 'danger')
  assert.ok(candidates.length)
  assert.equal(assessPerformance(candidates[0].parts, goal).tone, 'good')
  assert.equal(assessPerformance(candidates[0].parts, game(cyberpunk, '다른 게임')).tone, 'caution')
})

test('작업별 기준에 없는 CPU와 GPU를 미확인으로 집계하지 않는다', () => {
  const result = assessPerformance([ram], { ...defaultGoal(), purpose: 'DEVELOPMENT', programs: ['VS Code', 'Unity'] })
  assert.equal(result.tone, 'good')
  assert.match(result.detail, /RAM 기준/)
  assert.doesNotMatch(result.detail, /CPU|GPU|VRAM/)
  const office = assessPerformance([ram], { ...defaultGoal(), purpose: 'OFFICE', programs: ['문서·스프레드시트'] })
  assert.equal(office.tone, 'neutral')
  assert.match(office.detail, /문서·스프레드시트.*자료 없음/)
  assert.equal(assessPerformance(desktop, defaultGoal()).tone, 'neutral')
})

test('편집 해상도와 작업 규모에 맞는 수치만 비교하며 여러 프로그램의 누락과 미달을 구분한다', () => {
  const parts = [part('GPU', 'GeForce RTX 4060'), part('RAM', 'DDR4', { capacityBytes: 16 * GiB })]
  const goal = work('Premiere Pro')
  assert.equal(assessPerformance(parts, { ...goal, videoResolution: 'FHD' }).tone, 'good')
  assert.match(assessPerformance(parts, goal).detail, /Premiere Pro.*RAM 부족/)
  const result = assessPerformance(parts, { ...work('Premiere Pro', 'DaVinci Resolve'), workload: 'HEAVY', videoResolution: 'FHD' })
  assert.equal(result.tone, 'danger')
  assert.match(result.detail, /DaVinci Resolve.*RAM·VRAM 부족/)
  assert.doesNotMatch(result.detail, /Premiere Pro/)
  assert.equal(assessPerformance([ram], goal).tone, 'caution')
  assert.match(assessPerformance([ram], goal).detail, /VRAM 확인 필요/)
  assert.equal(assessPerformance(desktop, work('Blender', '미지원 프로그램')).tone, 'caution')
})

test('직접 고른 CPU의 코어 수로 Blender 기준을 다시 검사하고 유지로 돌리면 기존 미확인 상태가 된다', () => {
  const parts = [part('CPU', 'Ryzen 5 5600'), gpu, part('RAM', 'DDR4', { capacityBytes: 16 * GiB }, 2)]
  const goal = work('Blender')
  const replacement = product('AMD Ryzen 7 3800X', { socketCode: 'AM4', coreCount: 8 })
  const options = buildUpgradeOptions({ parts, kinds: ['CPU', 'GPU'], productsByKind: { CPU: [replacement] },
    targets: planTargets(parts, goal), budgetWon: goal.budgetWon, cpuMetric: 'WORK' })
  const plan = options.plans.BALANCED
  assert.equal(assessPerformance(parts, goal).tone, 'caution')
  const selected = applyOverrides(plan, { CPU: replacement.id }, options)
  assert.equal(assessPerformance(applyPlan(parts, selected), goal).tone, 'good')
  const keep = applyOverrides(plan, { CPU: KEEP }, options)
  assert.match(assessPerformance(applyPlan(parts, keep), goal).detail, /CPU 코어 확인 필요/)
})

test('Premiere의 장치 기준을 통과해도 재생에 프록시가 필요하거나 예상값이 없으면 표시한다', () => {
  const parts = [part('CPU', 'Core i5-6500'), part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GiB }), ram]
  const goal = work('Premiere Pro')
  const playback = assessPerformance(parts, goal)
  assert.equal(playback.title, '사양 기준 충족')
  assert.match(playback.detail, /RAM·VRAM 기준 충족.*프록시 권장/)
  assert.match(assessPerformance(parts.slice(1), goal).detail, /내보내기 시간·타임라인 재생 추정 불가/)
})
