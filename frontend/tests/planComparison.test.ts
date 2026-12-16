import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput, PartType } from '../src/features/pc-scan/types.ts'
import { estimateGameFrames, frameText } from '../src/features/planner/frameEstimate.ts'
import { comparisonMetrics, type ComparisonMetric } from '../src/features/planner/planComparison.ts'
import { defaultGoal, type UpgradeGoal } from '../src/features/planner/plannerGoal.ts'
import { diagnoseProgram } from '../src/features/planner/workloadEstimate.ts'

function part(type: PartType, displayName: string, specs: PartInput['specs'] = {}, quantity = 1): PartInput {
  return { type, displayName, specs, quantity, source: 'MANUAL', rawName: null, matchStatus: 'UNMATCHED', catalogProductId: null }
}
const cpu = part('CPU', 'Ryzen 7 9800X3D')
const gpu = part('GPU', 'GeForce RTX 4070')
const fast = part('GPU', 'GeForce RTX 4090')
const ram = part('RAM', 'DDR5', { capacityBytes: 16 * 1024 ** 3 }, 2)
const game = (...games: string[]): UpgradeGoal => ({ ...defaultGoal(), purpose: 'GAME', games })
const cyberpunk = '사이버펑크 2077'
const overwatch = '오버워치 2'
const identity = ({ key, label, before }: ComparisonMetric) => ({ key, label, before })

test('플랜마다 목표 달성 여부가 달라도 같은 게임과 화질별로 비교한다', () => {
  const goal = game('미지원 게임', cyberpunk, '배틀그라운드')
  const current = [cpu, gpu]
  const slow = comparisonMetrics(current, [cpu, part('GPU', 'GeForce GTX 1660 SUPER')], goal)
  const quick = comparisonMetrics(current, [cpu, fast], goal)
  assert.deepEqual(slow.map(identity), quick.map(identity))
  assert.deepEqual(quick.map(row => row.label), [
    '사이버펑크 2077 · FHD(1080p) · 낮음', '사이버펑크 2077 · FHD(1080p) · 높음', '배틀그라운드 · FHD(1080p) · 높음 수준',
  ])
  assert.deepEqual(quick.map(row => row.game), [cyberpunk, cyberpunk, '배틀그라운드'])
  assert.equal(slow[1].verdict, 'BELOW')
  assert.equal(quick[1].verdict, 'MEETS')
  assert.match(quick[1].after, /fps 이상$/)
  const [low, high] = estimateGameFrames([cpu, fast], cyberpunk, 'FHD', 60)
  assert.deepEqual(quick.slice(0, 2).map(row => row.afterFrame), [low, high])
  assert.deepEqual(quick.slice(0, 2).map(row => row.after), [frameText(low), frameText(high)])
})

test('CPU 한계, 목표 경계, 한쪽만 추정 가능한 경우를 원래 판정대로 유지한다', () => {
  const goal: UpgradeGoal = { ...game(overwatch), targetFps: 144 }
  const limited = [part('CPU', 'Intel(R) Core(TM) i5-10400F CPU @ 2.90GHz'), fast]
  const [row] = comparisonMetrics([fast], limited, goal)
  assert.equal(row.before, '추정 불가')
  assert.equal(row.verdict, 'BORDERLINE')
  assert.equal(row.cpuLimited, true)
  const [missing] = comparisonMetrics(limited, [fast], goal)
  assert.equal(missing.before, row.after)
  assert.equal(missing.after, '추정 불가')
  assert.equal(missing.afterFrame?.status, 'UNKNOWN')
  assert.equal(missing.verdict, null)
})

test('중복 게임은 한 번만 표시하고 발로란트 QHD의 실제 설정을 표시한다', () => {
  const metrics = comparisonMetrics([], [], { ...game('발로란트', '발로란트'), resolution: 'QHD' })
  assert.deepEqual(metrics.map(metric => metric.label), ['발로란트 · QHD(1440p) · 중간 설정 기준'])
})

test('개발용 플랜에서 CPU와 RAM 중 무엇을 바꿔도 실행 수와 컴파일 시간을 별도 행으로 비교한다', () => {
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'DEVELOPMENT', programs: ['Docker·가상 머신', 'Android Studio'] }
  const processor = comparisonMetrics([], [cpu], goal)
  const memory = comparisonMetrics([], [ram], goal)
  assert.deepEqual(processor.map(identity), memory.map(identity))
  assert.deepEqual(processor.map(row => row.kind), ['CONTAINERS', 'COMPILE', 'EMULATORS', 'COMPILE', 'RAM', 'VRAM'])
  assert.equal(new Set(processor.map(row => row.key)).size, processor.length)
  assert.equal(processor[0].after, '추정 불가')
  assert.match(processor[1].after, /초$/)
  assert.match(memory[0].after, /컨테이너/)
  assert.equal(memory[1].after, '추정 불가')
  assert.equal(memory[4].after, '32GB')
  assert.equal(memory[5].after, '미확인')
  assert.ok(memory.every(row => row.verdict === null))
})

test('영상 편집 해상도에 따른 내보내기·재생·편집 성능과 다른 작업의 지표를 빠짐없이 비교한다', () => {
  const goal: UpgradeGoal = {
    ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro', 'Blender'], videoResolution: '8K',
  }
  const parts = [cpu, gpu, ram]
  const rows = comparisonMetrics([], parts, goal)
  assert.deepEqual(rows.map(row => row.kind),
    ['PREMIERE_EXPORT', 'PREMIERE_PLAYBACK', 'VIDEO', 'BLENDER_RENDER', 'RAM', 'VRAM'])
  assert.match(rows[0].label, /8K/)
  const estimates = diagnoseProgram('Premiere Pro', parts, goal.workload, '8K')!.estimates
  assert.deepEqual(rows.filter(row => row.program === 'Premiere Pro').map(row => row.after), estimates.map(item => item.value))
  assert.equal(rows[5].after, '12GB (모델명 기준)')
})

test('목표와 관계없는 용량이나 지원하지 않는 용도의 지표를 만들지 않는다', () => {
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'DEVELOPMENT', programs: ['VS Code'] }
  assert.deepEqual(comparisonMetrics([], [gpu], goal).map(row => row.kind), ['COMPILE', 'RAM'])
  assert.deepEqual(comparisonMetrics([], [cpu], { ...goal, programs: ['미지원 프로그램'] }), [])
  assert.deepEqual(comparisonMetrics([], [cpu], { ...goal, purpose: 'OFFICE' }), [])
  assert.deepEqual(comparisonMetrics([], [gpu], game('미지원 게임')), [])
})
