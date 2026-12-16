import assert from 'node:assert/strict'
import test from 'node:test'
import { localCompatibilityChecks, mergeCompatibilityChecks, type CompatibilityCheck } from '../src/features/builder/compatibility.ts'
import { buildCompatibilityGuide, type CompatibilityScope } from '../src/features/builder/compatibilityGuide.ts'
import { createManualDraft } from '../src/features/pc/partDraft.ts'

const check = (code: string, message: string, affectedFields: string[], requiredInformation?: string[],
  status: CompatibilityCheck['status'] = 'NEEDS_CHECK'): CompatibilityCheck =>
  ({ code, message, affectedFields, requiredInformation, status })

function guideFor(checks: CompatibilityCheck[], scope: CompatibilityScope = { missing: [], unlinked: [] }) {
  const original = structuredClone(checks)
  const result = mergeCompatibilityChecks({ status: 'COMPATIBLE', checks: [] }, checks)
  const guide = buildCompatibilityGuide({ status: 'done', result }, scope)
  // 요약에서 합치거나 접은 판정도 전체 검사에서는 순서와 근거가 보존돼야 한다.
  assert.deepEqual(guide.checks, original)
  return guide
}

const board = 'motherboardProductId'
const cpuBoard = ['cpuProductId', board]
const supportFields = [...cpuBoard, 'motherboardRevision', 'cpuStepping']
const missingSupport = check('CPU_MANUFACTURER_SUPPORT', '제조사의 해당 CPU·메인보드 지원 자료가 없습니다.',
  supportFields, ['manufacturerCpuSupport'])
const deferredBios = check('CPU_BIOS', '지원 항목을 확인한 뒤 BIOS 조건을 검사해야 합니다.',
  ['currentBiosVersion'], ['manufacturerCpuSupport'])

test('CPU만 선택했을 때 연쇄적으로 발생하는 8개 검사는 보드와 RAM 입력 대기 하나로 안내한다', () => {
  const checks = [
    check('CATALOG_LINK_motherboardProductId', '부품을 정확한 카탈로그 제품과 연결해야 합니다.', [board], [board]),
    check('CPU_SOCKET', 'CPU와 메인보드 소켓 정보가 부족합니다.', cpuBoard, cpuBoard),
    missingSupport, deferredBios,
    check('RAM_SELECTION', '실제 장착할 RAM을 지정해 주세요.', ['ram'], ['ram']),
    check('RAM_SLOT_COUNT', 'RAM 구성 또는 메인보드 슬롯 수를 확인해야 합니다.',
      [board, 'ram'], ['ram', 'motherboardSpecification.memorySlotCount']),
    check('CPU_RAM_CAPACITY', '총 RAM 용량 또는 CPU의 공표 최대 메모리 용량을 확인해야 합니다.', ['cpuProductId', 'ram'], ['ram']),
    check('MOTHERBOARD_RAM_CAPACITY', '총 RAM 용량 또는 메인보드의 공표 최대 메모리 용량을 확인해야 합니다.',
      [board, 'ram'], ['ram', 'motherboardSpecification.maxMemoryBytes']),
  ]
  const guide = guideFor(checks, { missing: ['MOTHERBOARD', 'RAM', 'GPU', 'PSU', 'CASE'], unlinked: [] })
  assert.equal(guide.summary.tone, 'neutral')
  assert.match(guide.summary.title, /입력 대기/)
  assert.deepEqual(new Set(guide.waiting?.types), new Set(['MOTHERBOARD', 'RAM']))
  assert.deepEqual(guide.waiting?.checks, checks)
  assert.ok(checks.every(item => guide.displayStatus(item) === 'WAITING'))
  assert.equal(guide.conflicts.length + guide.actions.length + guide.references.length, 0)
})

test('CPU와 보드가 연결돼도 제조사 지원 자료가 없어 보류된 BIOS는 같은 참고 항목으로 묶는다', () => {
  const guide = guideFor([missingSupport, deferredBios])
  assert.equal(guide.waiting, null)
  assert.equal(guide.actions.length, 0)
  assert.equal(guide.references.length, 1)
  assert.deepEqual(guide.references[0].checks, [missingSupport, deferredBios])
})

test('보드 리비전과 현재 BIOS 버전 등 사용자가 직접 확인할 수 있는 조건을 남긴다', () => {
  const revision = check('CPU_MANUFACTURER_SUPPORT', '실제 메인보드 리비전을 확인해야 합니다.',
    supportFields, ['motherboardRevision', 'manufacturerCpuSupport'])
  const bios = check('CPU_BIOS', '현재 BIOS를 확인해 주세요.', [board, 'motherboardRevision', 'cpuStepping', 'currentBiosVersion'],
    ['currentBiosVersion', 'manufacturerBiosVersionHistory'])
  for (const checks of [[revision, deferredBios], [bios]]) {
    const guide = guideFor(checks)
    assert.equal(guide.summary.tone, 'caution')
    assert.equal(guide.actions.length, 1)
    assert.deepEqual(guide.actions[0].checks, checks)
    assert.equal(guide.references.length, 0)
  }
})

const gpuCase = ['gpuProductId', 'caseProductId']
const psuCase = ['psuProductId', 'caseProductId']
const gpuPsu = ['gpuProductId', 'psuProductId']

test('NR200에서 Pop Air로 교체하면 장착 규격 충돌 3건과 남은 확인 4건을 구분한다', () => {
  const pending = [
    check('CPU_SOCKET', '소켓 일치', cpuBoard, [], 'COMPATIBLE'),
    check('RAM_SLOT_COUNT', '슬롯 충분', [board, 'ram'], [], 'COMPATIBLE'),
    check('CPU_MANUFACTURER_SUPPORT', 'CPU 스테핑 확인', supportFields, ['cpuStepping']),
    deferredBios,
    check('GPU_CASE_LENGTH', '그래픽카드 길이 조건 확인', gpuCase, ['caseInstallationConditions']),
    check('GPU_CASE_INSTALLATION', '팬과 배선 공간 확인', gpuCase, ['gpuInstallationConditions']),
    check('PSU_CASE_INSTALLATION', '파워 배선 공간 확인', psuCase, ['psuInstallationConditions']),
    check('GPU_PSU_CONNECTORS', '독립 케이블 수 확인', gpuPsu, ['independentGpuPowerCables']),
  ]
  const nr200 = [
    check('MOTHERBOARD_CASE_FORM', 'Micro-ATX 미지원', [board, 'caseProductId'], [], 'INCOMPATIBLE'),
    check('PSU_CASE_FORM', 'ATX 파워 미지원', psuCase, [], 'INCOMPATIBLE'),
    check('PSU_CASE_LENGTH', '파워 길이 140 mm / 한도 130 mm', psuCase, [], 'INCOMPATIBLE'),
  ]
  const popAir = nr200.map(({ code, affectedFields }) => check(code, '규격 일치', affectedFields, [], 'COMPATIBLE'))
  const before = guideFor([...pending, ...nr200])
  const after = guideFor([...pending, ...popAir])
  assert.equal(before.summary.title, '비호환 3건')
  assert.equal(before.caseFitConfirmed, false)
  assert.equal(after.caseFitConfirmed, true)
  assert.equal(after.conflicts.length, 0)
  assert.equal(after.summary.title, '확인 필요 4건')
  assert.equal(after.summary.tone, 'caution')
  assert.deepEqual(before.actions, after.actions)

  // 수치가 빠지거나 확인이 보류된 경우와 다른 부품 충돌이 남은 경우는 통과가 아니다.
  const partial = [...pending, ...popAir.slice(0, 2)]
  assert.equal(guideFor(partial).caseFitConfirmed, false)
  assert.equal(guideFor([...partial, check('PSU_CASE_LENGTH', '제원 확인', psuCase, psuCase)]).caseFitConfirmed, false)
  assert.equal(guideFor([...pending, ...popAir, check('GPU_PSU_WATTAGE', '출력 부족', gpuPsu, [], 'INCOMPATIBLE')]).caseFitConfirmed, false)
  assert.equal(guideFor([...pending, ...popAir], { missing: [], unlinked: ['CASE'] }).caseFitConfirmed, false)
})

test('길이와 높이 초과, 최소 출력 미달은 각각 해결해야 할 비호환으로 남긴다', () => {
  const failures = [
    check('GPU_CASE_LENGTH', '그래픽카드 길이가 허용 공간을 초과합니다.', gpuCase, [], 'INCOMPATIBLE'),
    check('GPU_CASE_HEIGHT', '그래픽카드 높이가 허용 공간을 초과합니다.', gpuCase, [], 'INCOMPATIBLE'),
    check('GPU_PSU_WATTAGE', '파워 정격이 공표 최소 출력에 미달합니다.', gpuPsu, [], 'INCOMPATIBLE'),
  ]
  const guide = guideFor(failures)
  assert.equal(guide.summary.tone, 'danger')
  assert.equal(guide.conflicts.length, failures.length)
  assert.deepEqual(new Set(guide.conflicts.flatMap((item) => item.checks)), new Set(failures))
})

test('16핀 세부 규격 확인은 제품 ID만 요구하는 응답이어도 권장 출력 미달과 별개로 안내한다', () => {
  const connector = check('GPU_PSU_CONNECTORS', '그래픽카드의 16핀 세부 규격을 확인해야 합니다.', gpuPsu, gpuPsu)
  const power = check('GPU_PSU_WATTAGE', '권장 출력보다 낮아 실제 시스템 조건을 확인해야 합니다.', gpuPsu, ['systemPowerConditions'])
  const guide = guideFor([power, connector])
  assert.equal(guide.actions.length, 2)
  assert.deepEqual(new Set(guide.actions.flatMap((item) => item.checks)), new Set([connector, power]))
})

test('케이스의 조건부 장착 치수는 그래픽카드와 파워를 나눠 한 번씩 안내한다', () => {
  const gpu = [
    check('GPU_CASE_LENGTH', '그래픽카드 길이의 적용 조건을 확인해 주세요.', gpuCase, ['caseInstallationConditions']),
    check('GPU_CASE_HEIGHT', '그래픽카드 높이의 적용 조건을 확인해 주세요.', gpuCase, ['caseInstallationConditions']),
    check('GPU_CASE_INSTALLATION', '팬과 라디에이터의 여유 공간을 확인해 주세요.', gpuCase, ['gpuInstallationConditions']),
  ]
  const psu = [
    check('PSU_CASE_LENGTH', '파워 길이의 적용 조건을 확인해 주세요.', psuCase, ['caseInstallationConditions']),
    check('PSU_CASE_INSTALLATION', '드라이브 베이와 배선 공간을 확인해 주세요.', psuCase, ['psuInstallationConditions']),
  ]
  const guide = guideFor([...gpu, ...psu])
  assert.equal(guide.actions.length, 2)
  for (const [type, checks] of [['GPU', gpu], ['PSU', psu]] as const) {
    const item = guide.actions.find((entry) => entry.types.includes(type))
    assert.deepEqual(new Set(item?.checks), new Set(checks))
  }
})

test('통과·참고·미정의 검사가 섞여도 새 확인 항목을 숨기지 않는다', () => {
  const socket = check('CPU_SOCKET', 'CPU와 메인보드 소켓이 일치합니다.', cpuBoard, [], 'COMPATIBLE')
  const unknown = check('FUTURE_CPU_CHECK', '추가 조건을 확인해 주세요.', cpuBoard)
  const guide = guideFor([socket, missingSupport, deferredBios, unknown])
  assert.equal(guide.summary.tone, 'caution')
  assert.deepEqual(guide.actions.flatMap((item) => item.checks), [unknown])
  assert.equal(guide.references.length, 1)
})

test('중복 선택과 수량 오류는 부품 입력 대기에 묻히지 않는다', () => {
  const checks = localCompatibilityChecks([
    { ...createManualDraft('CPU'), displayName: 'CPU A' },
    { ...createManualDraft('CPU'), displayName: 'CPU B' },
    { ...createManualDraft('GPU'), displayName: 'GPU', quantity: 2 },
    { ...createManualDraft('RAM'), displayName: 'RAM', quantity: 0 },
  ])
  const guide = guideFor(checks, { missing: ['MOTHERBOARD', 'PSU', 'CASE'], unlinked: ['CPU', 'GPU', 'RAM'] })
  assert.equal(guide.summary.tone, 'caution')
  assert.equal(guide.actions.length, 3)
  assert.deepEqual(new Set(guide.actions.flatMap((item) => item.checks)), new Set(checks))
})

test('수량을 먼저 수정해야 하는 부품에는 카탈로그 연결을 중복 요구하지 않는다', () => {
  const invalid = localCompatibilityChecks([{ ...createManualDraft('CPU'), quantity: 2, displayName: '임의 CPU' }])
  const link = check('CATALOG_LINK_cpuProductId', '상품에 연결하세요.', ['cpuProductId'])
  const guide = guideFor([link, ...invalid], { missing: [], unlinked: ['CPU'] })
  assert.equal(guide.waiting, null)
  assert.deepEqual(guide.actions.flatMap(item => item.checks), invalid)
  const invalidRam = localCompatibilityChecks([{ ...createManualDraft('RAM'), quantity: 0, displayName: 'RAM' }])
  assert.equal(guideFor(invalidRam, { missing: [], unlinked: ['RAM'] }).waiting, null)
  const slots = check('RAM_SLOT_COUNT', '메인보드 슬롯을 확인하세요.', [board, 'ram'])
  assert.equal(guideFor([...invalidRam, slots]).actions.length, 2)
})

test('지원 목록 적용을 위한 보드 리비전 확인은 후속 BIOS 안내와 함께 조치 하나로 표시한다', () => {
  const revision = check('CPU_MANUFACTURER_SUPPORT', '보드 리비전 확인', supportFields, ['motherboardRevision', 'manufacturerCpuSupport'])
  const guide = guideFor([revision, deferredBios])
  assert.equal(guide.actions.length, 1)
  assert.deepEqual(guide.actions[0].checks, [revision, deferredBios])
  assert.equal(guide.references.length, 0)
})

test('모두 연결한 뒤에도 소켓·DDR 비교 자료가 없으면 미확인으로 두고 새 요구 사항은 직접 안내한다', () => {
  const row = 'ram[0].catalogProductId'
  const socket = check('CPU_SOCKET', '소켓 정보가 부족합니다.', cpuBoard, cpuBoard)
  const ddr = check('CPU_RAM_TYPE_0', 'DDR 자료가 부족합니다.', ['cpuProductId', row], ['cpuMemorySupport.supportedTypes', row])
  const guide = guideFor([socket, ddr])
  assert.equal(guide.summary.title, '일부 미확인')
  assert.equal(guide.actions.length, 0)
  assert.ok([socket, ddr].every(item => guide.displayStatus(item) === 'INFO'))
  const extra = { ...socket, requiredInformation: [...cpuBoard, 'otherCondition'] }
  assert.deepEqual(guideFor([extra]).actions[0].checks, [extra])
  const single = check('CPU_SOCKET', '소켓 일치', cpuBoard, [], 'COMPATIBLE')
  assert.equal(guideFor([single]).summary.title, '일부 검사 제외')
})

test('여러 RAM 행의 같은 원인은 한 번만 안내하되 원본 두 행은 모두 추적한다', () => {
  const checks = [0, 1].map(i => check(`MOTHERBOARD_RAM_TYPE_${i}`, '두 DDR 규격이 다릅니다.',
    [board, `ram[${i}].catalogProductId`], [], 'INCOMPATIBLE'))
  const guide = guideFor(checks)
  assert.equal(guide.conflicts.length, 1)
  assert.deepEqual(guide.conflicts[0].checks, checks)
})

test('공간과 전원 요약에서 비교 기준과 수치, 단위를 유지한다', () => {
  const length = check('GPU_CASE_LENGTH', '그래픽카드 길이 320.5 mm / 케이스 허용값 300 mm: 허용 공간을 초과합니다.',
    gpuCase, [], 'INCOMPATIBLE')
  const power = check('GPU_PSU_WATTAGE', '파워 정격 500 W / 그래픽카드 제조사 최소 시스템 출력 650 W: 공표 최소 출력에 미달합니다.',
    gpuPsu, [], 'INCOMPATIBLE')
  const guide = guideFor([length, power])
  assert.match(guide.conflicts[0].message, /320\.5 mm.*케이스 한도 300 mm/)
  assert.match(guide.conflicts[1].message, /500 W.*최소 요구 출력 650 W/)
  assert.equal(guideFor([{ ...length, message: '추가 장착 공간이 필요합니다.' }]).summary.detail, '추가 장착 공간이 필요합니다.')
})

test('RAM 한 행이 미연결이어도 다른 행의 ECC 확인과 DDR 불일치는 표시한다', () => {
  const first = 'ram[0].catalogProductId', second = 'ram[1].catalogProductId'
  const link = check('CATALOG_LINK_ram[0].catalogProductId', '부품을 정확한 카탈로그 제품과 연결해야 합니다.', [first], [first])
  const features = [first, second].map((field, index) => check(`RAM_MODULE_FEATURES_${index}`,
    'ECC와 메인보드의 지원 조건을 확인해야 합니다.', [field], [field, 'manufacturerMemoryModuleSupport']))
  const mismatch = check('MOTHERBOARD_RAM_TYPE_1', '메인보드와 RAM의 DDR 종류가 다릅니다.', [board, second], [], 'INCOMPATIBLE')
  const guide = guideFor([link, features[0], mismatch, features[1]], { missing: [], unlinked: ['RAM'] })
  assert.deepEqual(guide.waiting?.checks, [link, features[0]])
  assert.deepEqual(guide.actions.flatMap((item) => item.checks), [features[1]])
  assert.deepEqual(guide.conflicts.flatMap((item) => item.checks), [mismatch])
  assert.equal(guide.summary.tone, 'danger')
})
