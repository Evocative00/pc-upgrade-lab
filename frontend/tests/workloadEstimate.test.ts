import assert from 'node:assert/strict'
import test from 'node:test'
import type { PartInput, PartType } from '../src/features/pc-scan/types.ts'
import { PROGRAMS } from '../src/features/planner/plannerGoal.ts'
import { exportExponents } from '../src/features/planner/premiereEstimate.ts'
import { PROGRAM_PROFILES, WORKLOAD_SOURCES } from '../src/features/planner/workloadData.ts'
import { compileEstimate, diagnoseProgram, pcFacts, selectedRequirement } from '../src/features/planner/workloadEstimate.ts'

const GIB = 1024 ** 3
function part(type: PartType, displayName: string, specs: PartInput['specs'] = {}, quantity = 1): PartInput {
  return { type, displayName, rawName: null, specs, quantity, source: 'MANUAL', catalogProductId: null, matchStatus: 'UNMATCHED' }
}
const desktop = [part('CPU', '13th Gen Intel(R) Core(TM) i5-13600KF', { cores: 14, logicalProcessors: 20 }),
  part('GPU', 'GeForce RTX 4060 Ti VENTUS 2X BLACK 16G OC'), part('RAM', 'DDR5 16GB', { capacityBytes: 16 * GIB }, 2)]

test('영상·개발 프로그램 목록 전부 공식 사양 자료와 출처를 가진다', () => {
  for (const program of [...PROGRAMS.CREATION, ...PROGRAMS.DEVELOPMENT]) {
    const profile = PROGRAM_PROFILES[program]
    assert.ok(profile, program)
    for (const id of profile.sourceIds) assert.ok(WORKLOAD_SOURCES[id]?.url.startsWith('https://'), `${program} ${id}`)
  }
})

test('RAM은 모듈 수량까지 합치고, VRAM은 제원이 없으면 판매명에서 읽는다', () => {
  const facts = pcFacts(desktop)
  assert.equal(facts.ramGiB, 32)
  assert.equal(facts.vramGiB, 16)
  assert.equal(facts.vramInferred, true)
  assert.equal(pcFacts([part('RAM', 'DDR4', {})]).ramGiB, null)
})

test('내장 GPU가 먼저 수집되어도 외장 GPU 한 장의 성능과 VRAM으로 작업을 진단한다', () => {
  const integrated = part('GPU', 'Intel UHD Graphics 770', { vramBytes: GIB })
  const discrete = part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GIB })
  const ram = part('RAM', 'DDR5', { capacityBytes: 16 * GIB }, 2)
  const expected = pcFacts([ram, discrete])
  assert.equal(expected.vramGiB, 8)
  assert.ok(expected.gpuRelative && expected.gpuRenderScore)
  for (const parts of [[ram, integrated, discrete], [ram, discrete, integrated]]) {
    assert.deepEqual(pcFacts(parts), expected)
    assert.equal(diagnoseProgram('Premiere Pro', parts, 'LIGHT', '4K')!.target.verdict, 'PASS')
  }
})

test('RAM에 미확인 모듈이나 잘못된 수량·용량, 정수 범위 초과가 있으면 총량을 추정하지 않는다', () => {
  const ram = (capacityBytes: number | null, quantity = 1) => part('RAM', 'DDR4', { capacityBytes }, quantity)
  assert.equal(pcFacts([ram(8 * GIB, 2), ram(16 * GIB)]).ramGiB, 32)
  for (const parts of [
    [ram(8 * GIB), ram(null)], [ram(8 * GIB, 0)], [ram(GIB, 1.5)], [ram(GIB, 65)],
    [ram(0)], [ram(-1)], [ram(Infinity)], [ram(GIB + 0.5)],
    [ram(Number.MAX_SAFE_INTEGER, 2)], [ram(Number.MAX_SAFE_INTEGER), ram(1)],
  ]) {
    assert.equal(pcFacts(parts).ramGiB, null)
    const result = diagnoseProgram('Docker·가상 머신', parts, 'MEDIUM')!
    assert.equal(result.target.verdict, 'UNKNOWN')
    assert.equal(result.estimates[0].known, false)
  }
})

test('Premiere 1080p는 일반 권장과 구분해 RAM 16GB와 VRAM 4GB로 진단한다', () => {
  const parts = [part('GPU', 'GeForce GTX 1650', { vramBytes: 4 * GIB }), part('RAM', 'DDR4', { capacityBytes: 8 * GIB }, 2)]
  const diagnosis = diagnoseProgram('Premiere Pro', parts, 'HEAVY', 'FHD')!
  assert.deepEqual(selectedRequirement(diagnosis.profile, 'HEAVY', 'FHD'), { ramGiB: 16, vramGiB: 4 })
  assert.equal(diagnosis.target.level, 'FHD(1080p) 편집')
  assert.equal(diagnosis.target.verdict, 'PASS')
  assert.equal(diagnosis.levels.find((level) => level.level === '일반 권장')?.verdict, 'FAIL')
  assert.equal(diagnoseProgram('Premiere Pro', parts, 'LIGHT', '4K')!.target.verdict, 'FAIL')
})

test('Resolve는 작업 규모를 쓰고 별도 단계가 없는 프로그램은 일반 권장 기준을 쓴다', () => {
  const parts = [part('GPU', 'GeForce RTX 4060', { vramBytes: 8 * GIB }), part('RAM', 'DDR4', { capacityBytes: 16 * GIB })]
  const resolve = diagnoseProgram('DaVinci Resolve', parts, 'LIGHT', '8K')!
  assert.deepEqual(selectedRequirement(resolve.profile, 'LIGHT', '8K'), { ramGiB: 16, vramGiB: 8 })
  assert.equal(resolve.target.verdict, 'PASS')
  assert.equal(diagnoseProgram('DaVinci Resolve', parts, 'MEDIUM', 'FHD')!.target.verdict, 'FAIL')
  const editor = diagnoseProgram('VS Code', parts, 'HEAVY')!
  assert.deepEqual(selectedRequirement(editor.profile, 'HEAVY', '8K'), { ramGiB: 1 })
  assert.equal(editor.target.level, '일반 권장')
  assert.equal(editor.levels.length, 2)
  assert.equal(editor.target.verdict, 'PASS')
})

test('해상도별 기준을 우선하고 빠진 항목은 일반 권장으로 보완하며 최소 사양 이하로 낮추지 않는다', () => {
  const premiere = PROGRAM_PROFILES['Premiere Pro']
  const profile = {
    ...premiere,
    byResolution: { ...premiere.byResolution!, FHD: { label: '1080p 편집', ramGiB: 4 } },
    comfortable: PROGRAM_PROFILES['DaVinci Resolve'].comfortable,
    minimum: { ramGiB: 8, vramGiB: 4, cores: 2 },
  }
  assert.deepEqual(selectedRequirement(profile, 'HEAVY', 'FHD'), { ramGiB: 8, vramGiB: 8, cores: 2 })
})

test('작업 규모에 맞는 기준으로 RAM·VRAM 부족을 판정한다', () => {
  const small = [part('GPU', 'GeForce RTX 3060 8GB'), part('RAM', 'DDR4 8GB', { capacityBytes: 8 * GIB }, 2)]
  const premiere = diagnoseProgram('Premiere Pro', small, 'LIGHT', '8K')!
  const heavy = premiere.levels.find((level) => level.level === '8K(4320p) 편집')!
  assert.equal(heavy.verdict, 'FAIL')
  assert.equal(premiere.levels.find((level) => level.level === '공식 최소')!.verdict, 'PASS')
})

test('Blender 렌더 시간은 점수가 있는 장치만 독립적으로 추정한다', () => {
  const [render] = diagnoseProgram('Blender', desktop, 'MEDIUM')!.estimates
  assert.match(render.value, /GPU 약 \d+~\d+초 · CPU 약 \d+~\d+초/)
  assert.match(render.detail, /GPU가 CPU보다/)
  const [cpuOnly] = diagnoseProgram('Blender', [part('CPU', 'Ryzen 5 3600'), part('GPU', 'Radeon RX 580 Series')], 'MEDIUM')!.estimates
  assert.match(cpuOnly.value, /^CPU 약/)
  assert.match(cpuOnly.detail, /GPU 렌더 점수 자료 없음/)
  assert.doesNotMatch(cpuOnly.detail, /미지원/)
  const [gpuOnly] = diagnoseProgram('Blender', [part('CPU', '알 수 없는 CPU'), desktop[1]], 'MEDIUM')!.estimates
  assert.equal(gpuOnly.known, true)
  assert.equal(gpuOnly.value, render.value.split(' · ')[0])
  assert.match(gpuOnly.detail, /CPU 렌더 점수 자료 없음/)
  assert.equal(diagnoseProgram('Blender', [], 'MEDIUM')!.estimates[0].known, false)
})

test('CPU 쪽 렌더가 빠르거나 두 점수가 같으면 GPU가 더 빠르다고 표시하지 않는다', () => {
  const render = (cpu: string, gpu: string) =>
    diagnoseProgram('Blender', [part('CPU', cpu), part('GPU', gpu)], 'MEDIUM')!.estimates[0]
  assert.match(render('Ryzen 9 9950X', 'GeForce GT 1030').detail, /CPU가 GPU보다 약 10\.6배 빠름/)
  assert.match(render('12th Gen Intel Core i7-1255U', 'GeForce MX150').detail, /성능이 비슷함/)
})

test('컴파일 비교와 화면 표시가 같은 기준점과 반올림 전 초를 쓴다', () => {
  for (const score of [null, 0, -1, NaN, Infinity]) assert.equal(compileEstimate(score), null)
  const reference = pcFacts([part('CPU', 'Ryzen 9 9950X')]).cpuScore
  assert.ok(reference)
  const estimate = compileEstimate(reference)
  assert.deepEqual(estimate?.anchor, { cpu: 'Ryzen 9 9950X', seconds: 56 })
  assert.ok(estimate && Math.abs(estimate.seconds - 56) < 1e-6)
  const current = compileEstimate(pcFacts(desktop).cpuScore)
  assert.ok(current)
  const [compile] = diagnoseProgram('VS Code', desktop, 'MEDIUM')!.estimates
  assert.equal(compile.value, `약 ${Math.round(current.seconds * 0.7)}~${Math.round(current.seconds * 1.3)}초`)
  assert.ok(compile.detail.includes(current.anchor.cpu))
})

test('Premiere 내보내기 지수는 해상도별 모델을 따르고 반환값 변경이 내부 기준에 영향을 주지 않는다', () => {
  assert.deepEqual(exportExponents('FHD'), { cpuExponent: 0.2, gpuExponent: 0.3 })
  assert.deepEqual(exportExponents('4K'), { cpuExponent: 0.2, gpuExponent: 0.5 })
  assert.deepEqual(exportExponents('8K'), { cpuExponent: 0.9, gpuExponent: 0.2 })
  const factors = exportExponents('8K')
  factors.cpuExponent = 0
  assert.equal(exportExponents('8K').cpuExponent, 0.9)
})

test('개발 프로그램은 컴파일 시간, 에뮬레이터 수, 컨테이너 수를 낸다', () => {
  const studio = diagnoseProgram('Android Studio', desktop, 'MEDIUM')!
  assert.equal(studio.estimates[0].value, '약 6개')
  assert.match(studio.estimates[1].value, /약 \d+~\d+초/)
  const docker = diagnoseProgram('Docker·가상 머신', desktop, 'MEDIUM')!
  assert.match(docker.estimates[0].value, /컨테이너 약 32개 · VM 약 6대/)
  assert.match(docker.estimates[0].detail, /논리 프로세서 20개/)
})

test('부품을 모르면 숫자를 꾸며내지 않는다', () => {
  for (const estimate of diagnoseProgram('Android Studio', [], 'LIGHT')!.estimates) assert.equal(estimate.known, false)
  assert.equal(diagnoseProgram('없는 프로그램', desktop, 'LIGHT'), null)
})
