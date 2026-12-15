import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCompatibilityRequest, localCompatibilityChecks, mergeCompatibilityChecks,
  type CompatibilityCheck, type CompatibilityResult,
} from '../src/features/builder/compatibility.ts'
import type { CompatibilityState } from '../src/features/builder/useCompatibility.ts'
import type { PartType } from '../src/features/pc-scan/types.ts'
import type { PartDraft } from '../src/features/pc/types.ts'
import {
  compatibilityAssessment, summarizePlanCompatibility, summarizeReplacementCompatibility,
} from '../src/features/planner/planCompatibility.ts'
import type { ScoredProduct, UpgradePlan } from '../src/features/planner/upgradeRecommendation.ts'

const plan: UpgradePlan = {
  option: 'BALANCED', items: [], totalKrw: 0, budgetWon: 800_000, reason: '', fullFixKrw: null, custom: false,
}
const draft = (type: PartType, id: string | null, quantity = 1): PartDraft => ({
  type, key: `${type}-${id}`, displayName: id ?? `미연결 ${type}`, quantity, rawName: null, source: 'MANUAL',
  catalogProductId: id, matchStatus: id ? 'MATCHED' : 'UNMATCHED', specs: {}, edited: false, persisted: false,
})
const check = (code: string, status: CompatibilityCheck['status'], affectedFields: string[], message = code,
  requiredInformation?: string[]): CompatibilityCheck => ({ code, status, message, affectedFields, requiredInformation })
const done = (drafts: PartDraft[], checks: CompatibilityCheck[] = []): CompatibilityState => ({
  status: 'done', result: mergeCompatibilityChecks({ status: 'COMPATIBLE', checks }, localCompatibilityChecks(drafts)),
})

test('서버의 단일 필드와 RAM 인덱스를 최종 구성 순서로 연결하고 가장 나쁜 판정을 표시한다', () => {
  const drafts = [draft('CPU', 'cpu'), draft('STORAGE', 'ssd'), draft('RAM', 'ram-a'), draft('MOTHERBOARD', 'board'),
    draft('RAM', 'ram-b'), draft('GPU', 'gpu'), draft('PSU', 'psu'), draft('CASE', 'case')]
  const replacement: ScoredProduct = {
    id: 'ram-b', name: '교체 RAM', priceKrw: 10_000, priceKind: 'ESTIMATE', priceSource: null, priceUrl: null,
    score: 32, ratio: 2, vramGiB: null, meetsTarget: true,
  }
  const replacedPlan: UpgradePlan = { ...plan, items: [{ kind: 'RAM', currentLabel: '기존 RAM',
    target: { minScore: 32, minVramGiB: null, needed: true }, choice: replacement, meets: true, note: null }] }
  const checks = [
    check('CPU_SOCKET', 'COMPATIBLE', ['cpuProductId', 'motherboardProductId']),
    check('MOTHERBOARD_RAM_TYPE_0', 'COMPATIBLE', ['motherboardProductId', 'ram[0].catalogProductId']),
    check('MOTHERBOARD_RAM_TYPE_1', 'INCOMPATIBLE', ['motherboardProductId', 'ram[1].catalogProductId', 'ram[1].quantity'], 'DDR 불일치'),
    check('MOTHERBOARD_RAM_FORM_1', 'NEEDS_CHECK', ['motherboardProductId', 'ram[1].catalogProductId'], 'DDR 불일치'),
    check('GPU_PSU', 'COMPATIBLE', ['gpuProductId', 'psuProductId']),
    check('GPU_CASE_LENGTH', 'COMPATIBLE', ['gpuProductId', 'caseProductId']),
  ]
  const summary = summarizePlanCompatibility(drafts, replacedPlan, done(drafts, checks))
  assert.deepEqual(summary.byIndex.map((row) => row?.status ?? null),
    ['COMPATIBLE', null, 'COMPATIBLE', 'INCOMPATIBLE', 'INCOMPATIBLE', 'COMPATIBLE', 'COMPATIBLE', 'COMPATIBLE'])
  assert.deepEqual(summary.byIndex[4]?.messages, ['DDR 불일치'])
  assert.deepEqual(summary.badReplacedIds, ['ram-b'])
})

test('중복 행과 복수 수량으로 서버에서 제외한 단일 부품은 모두 확인 필요다', () => {
  for (const type of ['CPU', 'MOTHERBOARD', 'GPU', 'PSU', 'CASE'] as const) {
    for (const drafts of [[draft(type, `${type}-a`), draft(type, `${type}-b`)], [draft(type, `${type}-a`, 2)]]) {
      const summary = summarizePlanCompatibility(drafts, plan, done(drafts))
      assert.equal(summary.result?.status, 'NEEDS_CHECK')
      assert.ok(summary.byIndex.every((row) => row?.status === 'NEEDS_CHECK'), `${type}는 요청 제외를 호환으로 표시하면 안 된다`)
      assert.ok(summary.byIndex.every((row) => row!.messages.length === 1))
      assert.deepEqual(summary.unlinked, [])
    }
  }
})

test('수량 오류 RAM은 로컬 검증에 남기고 전송한 RAM 인덱스만 서버 결과에 연결한다', () => {
  for (const quantity of [0, 1.5, 65, NaN]) {
    const drafts = [draft('RAM', 'invalid', quantity), draft('STORAGE', 'ssd'), draft('RAM', 'valid')]
    assert.deepEqual(buildCompatibilityRequest(drafts)?.ram, [{ catalogProductId: 'valid', quantity: 1 }])
    const summary = summarizePlanCompatibility(drafts, plan, done(drafts, [
      check('RAM_MODULE_FEATURES_0', 'COMPATIBLE', ['ram[0].catalogProductId']),
    ]))
    assert.deepEqual(summary.byIndex.map((row) => row?.status ?? null), ['NEEDS_CHECK', null, 'COMPATIBLE'])
    assert.match(summary.byIndex[0]!.messages[0], /수량/)
    assert.deepEqual(summary.byIndex[2]!.messages, [])
  }
})

test('미연결 RAM도 서버 요청 인덱스에 포함하고 전체 RAM 검사도 각 전송 행에 연결한다', () => {
  const drafts = [draft('RAM', null), draft('RAM', 'linked')]
  assert.deepEqual(buildCompatibilityRequest(drafts)?.ram, [
    { catalogProductId: null, quantity: 1 }, { catalogProductId: 'linked', quantity: 1 },
  ])
  const summary = summarizePlanCompatibility(drafts, plan, done(drafts, [
    check('MOTHERBOARD_RAM_TYPE_1', 'INCOMPATIBLE', ['ram[1].catalogProductId']),
    check('RAM_SLOT_COUNT', 'NEEDS_CHECK', ['ram']),
  ]))
  assert.deepEqual(summary.byIndex.map((row) => row?.status), ['UNCHECKED', 'INCOMPATIBLE'])
  assert.deepEqual(summary.byIndex[1]!.messages, ['MOTHERBOARD_RAM_TYPE_1', 'RAM_SLOT_COUNT'])
  assert.deepEqual(summary.unlinked, ['RAM'])
})

test('64행을 넘어서 서버 검사에서 제외한 RAM을 호환으로 표시하지 않는다', () => {
  const drafts = Array.from({ length: 65 }, (_, index) => draft('RAM', `ram-${index}`))
  assert.equal(buildCompatibilityRequest(drafts), null)
  const summary = summarizePlanCompatibility(drafts, plan, done(drafts))
  assert.equal(summary.result?.checks[0].code, 'RAM_SELECTION_COUNT')
  assert.ok(summary.byIndex.every((row) => row?.status === 'NEEDS_CHECK'))
})

test('완료 결과에 해당 부품의 검사 항목이 없으면 호환을 추정하지 않는다', () => {
  const drafts = [draft('CPU', 'cpu'), draft('MOTHERBOARD', 'board'), draft('GPU', 'gpu')]
  const summary = summarizePlanCompatibility(drafts, plan, done(drafts, [
    check('CPU_SOCKET', 'COMPATIBLE', ['cpuProductId', 'motherboardProductId']),
  ]))
  assert.deepEqual(summary.byIndex.map((row) => row?.status), ['COMPATIBLE', 'COMPATIBLE', 'UNCHECKED'])
})

test('추가 부품 입력만 기다리는 행은 중립으로 두고 같은 행의 실제 확인 사항과 충돌을 우선한다', () => {
  const drafts = [draft('GPU', 'gpu')]
  const waiting = { ...check('GPU_PAIR_SELECTION', 'NEEDS_CHECK', ['gpuProductId'], '파워 또는 케이스를 선택하세요.'),
    requiredInformation: ['psuProductId', 'caseProductId'] }
  const summarize = (...extra: CompatibilityCheck[]) =>
    summarizeReplacementCompatibility(drafts, ['gpu'], done(drafts, [waiting, ...extra]))
  const only = summarize()
  assert.equal(only.byIndex[0]?.status, 'WAITING')
  assert.equal(only.guide.summary.tone, 'neutral')
  assert.deepEqual(only.badReplacedIds, [])
  const action = check('GPU_ADDITIONAL_CHECK', 'NEEDS_CHECK', ['gpuProductId'])
  assert.equal(summarize(action).byIndex[0]?.status, 'NEEDS_CHECK')
  const conflict = summarize(action, check('GPU_ADDITIONAL_CONFLICT', 'INCOMPATIBLE', ['gpuProductId']))
  assert.equal(conflict.byIndex[0]?.status, 'INCOMPATIBLE')
  assert.deepEqual(conflict.badReplacedIds, ['gpu'])
})

test('진행·오류·결과 초기화 중에는 지난 판정을 표시하지 않고 미연결과 미입력을 유지한다', () => {
  const drafts = [draft('CPU', 'cpu'), draft('RAM', null), draft('STORAGE', 'ssd')]
  const previous: CompatibilityResult = { status: 'INCOMPATIBLE', checks: [check('CPU_SOCKET', 'INCOMPATIBLE', ['cpuProductId'])] }
  assert.equal(summarizePlanCompatibility(drafts, plan, { status: 'done', result: previous }).byIndex[0]?.status, 'INCOMPATIBLE')
  for (const state of [{ status: 'idle' }, { status: 'loading' }, { status: 'error', message: '연결 오류' }] as CompatibilityState[]) {
    const summary = summarizePlanCompatibility(drafts, plan, state)
    assert.equal(summary.result, null)
    assert.deepEqual(summary.byIndex, [null, { status: 'UNCHECKED', messages: [] }, null])
    assert.deepEqual(summary.badReplacedIds, [])
    assert.deepEqual(summary.unlinked, ['RAM'])
    assert.deepEqual(summary.missing, ['MOTHERBOARD', 'GPU', 'PSU', 'CASE'])
  }
})

const linked = [draft('CPU', 'cpu'), draft('MOTHERBOARD', 'board'), draft('RAM', 'ram'),
  draft('GPU', 'gpu'), draft('PSU', 'psu'), draft('CASE', 'case')]
const passed = [
  check('CPU_SOCKET', 'COMPATIBLE', ['cpuProductId', 'motherboardProductId']),
  check('CPU_BIOS', 'COMPATIBLE', ['cpuProductId', 'motherboardProductId']),
  check('MOTHERBOARD_RAM_TYPE_0', 'COMPATIBLE', ['motherboardProductId', 'ram[0].catalogProductId']),
  check('GPU_PSU_WATTAGE', 'COMPATIBLE', ['gpuProductId', 'psuProductId']),
  check('GPU_CASE_LENGTH', 'COMPATIBLE', ['gpuProductId', 'caseProductId']),
]

test('서버가 필요한 정보의 종류를 주지 않으면 BIOS 확인 필요를 유지한다', () => {
  const bios = check('CPU_BIOS', 'NEEDS_CHECK', ['cpuProductId', 'motherboardProductId'],
    'CPU·보드 리비전·스테핑의 지원 항목을 확인한 뒤 BIOS 조건을 검사해야 합니다.')
  const summary = summarizePlanCompatibility(linked, plan, done(linked, [...passed.filter(c => c.code !== 'CPU_BIOS'), bios]))
  assert.deepEqual(summary.guide.actions.map(item => item.message), [bios.message])
  assert.deepEqual(summary.guide.references, [])
  assert.deepEqual(summary.byIndex.slice(0, 2).map(row => row?.status), ['NEEDS_CHECK', 'NEEDS_CHECK'])
  const idle = summarizePlanCompatibility(linked, plan, { status: 'idle' })
  assert.deepEqual(idle.guide.checks, [])
  assert.deepEqual(idle.guide.actions, [])
})

test('파워·케이스를 입력하지 않은 구성은 안내 한 줄만 추가하고 소켓과 DDR 검사 원문을 보존한다', () => {
  const drafts = linked.slice(0, 4)
  const checks = [
    check('CPU_SOCKET', 'COMPATIBLE', ['cpuProductId', 'motherboardProductId'], 'CPU와 메인보드 소켓이 일치합니다: AM4'),
    check('MOTHERBOARD_RAM_TYPE_0', 'COMPATIBLE', ['motherboardProductId', 'ram[0].catalogProductId'], 'DDR 종류가 일치합니다: DDR4'),
    check('RAM_SLOT_COUNT', 'COMPATIBLE', ['motherboardProductId', 'ram'], '실제 장착 모듈 2개 / 메인보드 슬롯 4개'),
    check('GPU_PAIR_SELECTION', 'NEEDS_CHECK', ['gpuProductId'], '파워 또는 케이스를 선택하세요.', ['psuProductId', 'caseProductId']),
  ]
  const { guide, byIndex } = summarizePlanCompatibility(drafts, plan, done(drafts, checks))
  assert.deepEqual(guide.checks, checks)
  assert.deepEqual(guide.waiting?.types, ['PSU', 'CASE'])
  assert.deepEqual(guide.waiting?.checks, [checks[3]])
  assert.deepEqual(guide.actions, [])
  assert.deepEqual(byIndex.map(row => row?.status), ['COMPATIBLE', 'COMPATIBLE', 'COMPATIBLE', 'WAITING'])
})

test('메모리 슬롯 수가 맞아도 DDR 충돌은 해당 행과 보고서에 보존한다', () => {
  const message = '메인보드는 DDR4, RAM은 DDR5라 장착할 수 없습니다.'
  const checks = [
    check('MOTHERBOARD_RAM_TYPE_0', 'INCOMPATIBLE', ['motherboardProductId', 'ram[0].catalogProductId'], message),
    check('RAM_SLOT_COUNT', 'COMPATIBLE', ['motherboardProductId', 'ram'], '슬롯 수 이내입니다.'),
  ]
  const { guide, byIndex } = summarizePlanCompatibility(linked, plan, done(linked, checks))
  assert.deepEqual(guide.conflicts.map(item => item.message), [message])
  assert.deepEqual(byIndex.slice(1, 3).map(row => row?.status), ['INCOMPATIBLE', 'INCOMPATIBLE'])
})

test('같은 행에서 제조사 자료만 없으면 미확인으로 두고 실제 확인 사항이 있으면 우선한다', () => {
  const fields = ['cpuProductId', 'ram[0].catalogProductId']
  const gap = check('CPU_RAM_CAPACITY', 'NEEDS_CHECK', fields, '최대 메모리 용량을 확인해야 합니다.', ['cpuMemorySupport.maxMemoryBytes'])
  const action = check('CPU_RAM_TYPE_0', 'NEEDS_CHECK', fields, 'RAM 종류를 확인해야 합니다.')
  const only = summarizePlanCompatibility(linked, plan, done(linked, [gap]))
  assert.equal(only.byIndex[2]?.status, 'INFO')
  assert.equal(only.guide.references.length, 1)
  const mixed = summarizePlanCompatibility(linked, plan, done(linked, [gap, action]))
  assert.equal(mixed.byIndex[2]?.status, 'NEEDS_CHECK')
  assert.deepEqual(mixed.guide.actions.map(item => item.message), [action.message])
})

test('실제 BIOS·보드 리비전·장착 RAM 확인은 제조사 자료 부재와 구분한다', () => {
  const checks = [
    check('CPU_BIOS', 'NEEDS_CHECK', ['cpuProductId', 'motherboardProductId'], '현재 BIOS를 확인해 주세요.',
      ['currentBiosVersion', 'manufacturerBiosVersionHistory']),
    check('CPU_MANUFACTURER_SUPPORT', 'NEEDS_CHECK', ['cpuProductId', 'motherboardProductId'], '메인보드 리비전을 확인해 주세요.',
      ['motherboardRevision', 'manufacturerCpuSupport']),
    check('RAM_MODULE_FEATURES_0', 'NEEDS_CHECK', ['ram[0].catalogProductId'], 'ECC·레지스터 메모리 지원 조건을 확인해 주세요.',
      ['ram[0]', 'manufacturerMemoryModuleSupport']),
    check('CPU_RAM_CAPACITY', 'NEEDS_CHECK', ['cpuProductId', 'ram'], '총 RAM 용량을 확인해 주세요.',
      ['ram[0]', 'cpuMemorySupport.maxMemoryBytes']),
    check('MOTHERBOARD_RAM_CAPACITY', 'NEEDS_CHECK', ['motherboardProductId', 'ram'], '메인보드 최대 용량 자료 없음.',
      ['motherboardSpecification.maxMemoryBytes']),
  ]
  const { guide } = summarizePlanCompatibility(linked, plan, done(linked, checks))
  assert.deepEqual(guide.actions.flatMap(item => item.checks), checks.slice(0, 4))
  assert.deepEqual(guide.references.flatMap(item => item.checks), [checks[4]])
  assert.equal(guide.summary.detail, checks[0].message)
})

function assess(drafts: PartDraft[], state: CompatibilityState) {
  const base = compatibilityAssessment(summarizePlanCompatibility(drafts, plan, state))
  const alternative = compatibilityAssessment(summarizeReplacementCompatibility(drafts, ['cpu', 'board'], state))
  assert.deepEqual(base, alternative)
  assert.doesNotMatch(base.detail, /[\r\n]/)
  return base
}

test('공통 호환 요약은 비호환을 먼저 알리고, 확인 사항 중 BIOS를 우선한다', () => {
  const pending = [
    check('RAM_MODULE_FEATURES_0', 'NEEDS_CHECK', ['ram'], 'ECC 조건을 확인하세요.'),
    check('CPU_BIOS', 'NEEDS_CHECK', ['cpuProductId', 'motherboardProductId'], '현재 BIOS 버전을 확인하세요.'),
  ]
  assert.deepEqual(assess(linked, done(linked, pending)), {
    tone: 'caution', title: '확인 필요 2건', detail: '현재 BIOS 버전을 확인하세요.',
  })
  const incompatible = [
    check('GPU_CASE_LENGTH', 'INCOMPATIBLE', ['gpuProductId', 'caseProductId'], '그래픽카드가\n너무 깁니다.'),
    check('GPU_PSU_WATTAGE', 'INCOMPATIBLE', ['gpuProductId', 'psuProductId'], '최소 출력 미달'),
  ]
  assert.deepEqual(assess(linked, done(linked, [...pending, ...incompatible])), {
    tone: 'danger', title: '비호환 2건', detail: '그래픽카드가 너무 깁니다.',
  })
  assert.match(assess(linked, done(linked, [pending[0]])).detail, /ECC/)
})

test('공통 호환 요약은 제조사 자료 부족을 호환 통과로 표시하지 않는다', () => {
  const gap = { ...check('CPU_RAM_CAPACITY', 'NEEDS_CHECK', ['cpuProductId', 'ram']),
    requiredInformation: ['cpuMemorySupport.maxMemoryBytes'] }
  const assessment = assess(linked, done(linked, [...passed, gap]))
  assert.equal(assessment.tone, 'neutral')
  assert.equal(assessment.title, '일부 미확인')
  assert.match(assessment.detail, /CPU.*최대 메모리/)
  const mixed = assess(linked, done(linked, [gap, check('CPU_BIOS', 'NEEDS_CHECK', [], 'BIOS 확인 필요')]))
  assert.equal(mixed.title, '확인 필요 1건')
  assert.match(mixed.detail, /BIOS/)
})

test('공통 호환 요약은 미연결·미입력·검사 누락을 구분하고 검사 범위만 안내한다', () => {
  const unlinked = [draft('CPU', null), ...linked.slice(1)]
  const link = assess(unlinked, done(unlinked, [check('CPU_CATALOG_LINK', 'NEEDS_CHECK', ['cpuProductId'])]))
  assert.match(link.detail, /CPU.*카탈로그.*연결/)
  const empty = [...linked.slice(0, 4), { ...draft('PSU', null), displayName: ' ' }]
  const summary = summarizePlanCompatibility(empty, plan, done(empty, passed.slice(0, 3)))
  assert.deepEqual(summary.unlinked, [])
  assert.deepEqual(summary.missing, ['PSU', 'CASE'])
  assert.equal(summary.byIndex.at(-1), null)
  const missing = assess(empty, summary.state)
  assert.equal(missing.tone, 'neutral')
  assert.match(missing.detail, /파워.*입력/)
  assert.equal(assess(linked, done(linked, passed.slice(0, -1))).title, '일부 검사 제외')
  assert.equal(assess(linked, done(linked, passed.slice(1))).title, '소켓 확인 필요')
  const complete = assess([...linked, draft('STORAGE', 'ssd')], done(linked, passed))
  assert.equal(complete.tone, 'good')
  assert.equal(complete.title, '검사 항목 호환')
  assert.match(complete.detail, /저장장치.*별도 확인/)
})

test('공통 호환 요약은 검사 전·진행·오류·빈 결과를 호환이나 비호환으로 단정하지 않는다', () => {
  assert.equal(assess(linked, { status: 'idle' }).title, '검사 전')
  assert.equal(assess(linked, { status: 'loading' }).title, '검사 중…')
  const failure = assess(linked, { status: 'error', message: '연결 오류' })
  assert.equal(failure.tone, 'caution')
  assert.equal(failure.title, '검사 실패')
  assert.match(failure.detail, /다시 검사/)
  const empty = assess(linked, done(linked))
  assert.equal(empty.tone, 'neutral')
  assert.equal(empty.title, '검사 결과 없음')
})

test('파워 요구 출력 이상이라는 안내에는 전체 시스템 전력 여유까지 일치한다는 표현을 붙이지 않는다', () => {
  const notice = '정격 750 W: 공표 요구 출력 이상입니다. 전체 PC 전력 여유는 별도 확인이 필요합니다.'
  const power = check('GPU_PSU_WATTAGE', 'COMPATIBLE', ['gpuProductId', 'psuProductId'], notice)
  const { guide } = summarizePlanCompatibility(linked, plan, done(linked, [power]))
  assert.equal(guide.checks[0].message, notice)
  assert.doesNotMatch(guide.summary.detail, /전력.*일치/)
})
