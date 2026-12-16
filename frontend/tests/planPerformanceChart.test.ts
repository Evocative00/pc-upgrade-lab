import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput } from '../src/features/pc-scan/types.ts'
import { comparisonMetrics, comparisonScale } from '../src/features/planner/planComparison.ts'
import { defaultGoal, type UpgradeGoal } from '../src/features/planner/plannerGoal.ts'
import { diagnoseProgram } from '../src/features/planner/workloadEstimate.ts'

function part(type: PartInput['type'], displayName: string): PartInput {
  return { type, displayName, quantity: 1, specs: {}, source: 'MANUAL', rawName: null,
    matchStatus: 'UNMATCHED', catalogProductId: null }
}
const before = [part('CPU', 'Ryzen 7 9800X3D'), part('GPU', 'GeForce GTX 1660 SUPER')]
const after = [part('CPU', 'Ryzen 9 9950X'), part('GPU', 'Radeon RX 7600')]
const game: UpgradeGoal = { ...defaultGoal(), purpose: 'GAME', games: ['사이버펑크 2077'], resolution: 'FHD', targetFps: 60 }
const editing: UpgradeGoal = { ...defaultGoal(), purpose: 'CREATION', programs: ['Premiere Pro', 'Blender'], videoResolution: '4K' }

test('같은 화질의 현재·교체 후 예상 범위와 목표선을 같은 축에 그린다', () => {
  const [, high] = comparisonMetrics(before, after, game)
  const scale = comparisonScale(high, game.targetFps)!
  assert.deepEqual([scale.before.low, scale.before.high], [39, 47])
  assert.deepEqual([scale.after.low, scale.after.high], [68, 83])
  assert.equal(scale.target, 60)
  assert.equal(scale.limit, 100)
  assert.equal(high.verdict, 'MEETS')
  const [, below] = comparisonMetrics(before, after, { ...game, targetFps: 144 })
  assert.equal(below.verdict, 'BELOW')
  assert.ok(comparisonScale(below, 144)!.limit > 144)
})

test('전후 어느 쪽이든 범위가 열려 있거나 추정이 불가능하면 축 없이 기존 표기를 쓴다', () => {
  const fast = [before[0], part('GPU', 'GeForce RTX 4090')]
  for (const parts of [fast, []]) {
    const [, first] = comparisonMetrics(parts, after, game)
    const [, last] = comparisonMetrics(before, parts, game)
    assert.equal(comparisonScale(first, 60), undefined)
    assert.equal(comparisonScale(last, 60), undefined)
    assert.match(first.before, parts.length ? /fps 이상/ : /추정 불가/)
    assert.equal(first.before, last.after)
  }
})

test('내보내기는 분으로 반올림한 문구 대신 원래 초 단위 축을 쓰고, 재생 등급과 복수 장치에는 축을 만들지 않는다', () => {
  const [timing, ...others] = comparisonMetrics(before, after, editing)
  const estimate = (pc: PartInput[]) => diagnoseProgram('Premiere Pro', pc, editing.workload, '4K')!.estimates[0]
  const scale = comparisonScale(timing, 60)!
  assert.equal(timing.before, estimate(before).value)
  assert.equal(timing.after, estimate(after).value)
  assert.deepEqual(scale.before, estimate(before).seconds)
  assert.deepEqual(scale.after, estimate(after).seconds)
  assert.equal(scale.limit, Math.max(scale.before.high, scale.after.high))
  assert.equal(scale.target, null)
  assert.ok(others.every(metric => !comparisonScale(metric, 60)))
  assert.match(others.find(metric => metric.kind === 'BLENDER_RENDER')!.after, /GPU.*초.*CPU.*초/)
  assert.equal(comparisonScale(comparisonMetrics([], after, editing)[0], 60), undefined)
})

test('컴파일 시간이 길어져도 원래 수치를 사용하고 FPS 목표선을 표시하지 않는다', () => {
  const goal: UpgradeGoal = { ...defaultGoal(), purpose: 'DEVELOPMENT', programs: ['Docker·가상 머신'] }
  const [containers, compile] = comparisonMetrics(after, before, goal)
  const scale = comparisonScale(compile, 144)!
  assert.equal(scale.target, null)
  assert.equal(scale.limit, scale.after.high)
  assert.ok(scale.before.high < scale.after.high)
  assert.equal(compile.after, `약 ${scale.after.low}~${scale.after.high}초`)
  assert.equal(comparisonScale(containers, 144), undefined)
})
