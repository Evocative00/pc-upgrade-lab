import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createManualDraft,
  getCapacityBytes,
  hasRestoredEdits,
  installedQuantityLabel,
  isUnnamedPart,
  linkCatalog,
  linkCatalogModel,
  planScanApply,
  renameDraft,
  setCapacityBytes,
  setCapacityInput,
  setQuantity,
  toDraft,
  toPartInputs,
  toPersistedDraft,
  unlinkCatalog,
  validatePcRequest,
  withEmptyRows,
} from '../src/features/pc/partDraft.ts'
import type { PartInput, ScanResult } from '../src/features/pc-scan/types.ts'

test('키트 이름에 포함된 용량과 별개로 실제 장착 모듈 수와 합계만 표시한다', () => {
  const ram = part('RAM', { displayName: 'Kingston FURY 16GB (2x8GB)', quantity: 2, specs: { capacityBytes: 8 * 1024 ** 3 } })
  assert.equal(installedQuantityLabel(ram), '모듈 2개 · 총 16 GiB')
  assert.equal(installedQuantityLabel({ ...ram, quantity: 1 }), '모듈 1개 · 총 8 GiB')
  assert.equal(installedQuantityLabel({ ...ram, specs: {} }), '모듈 2개')
  assert.equal(installedQuantityLabel(part('STORAGE', { quantity: 2 })), '× 2')
})

function part(type: PartInput['type'], overrides: Partial<PartInput> = {}): PartInput {
  return {
    type,
    displayName: `TEST ${type}`,
    rawName: `Fixture ${type}`,
    quantity: 1,
    source: 'AUTO',
    catalogProductId: null,
    matchStatus: 'UNMATCHED',
    specs: {},
    ...overrides,
  }
}

function scan(parts: PartInput[]): ScanResult {
  return {
    schemaVersion: 1,
    collectorVersion: 'test',
    collectedAt: '2026-09-28T12:00:00Z',
    parts,
    warnings: [],
  }
}

test('저장 후 다시 연 AUTO 보완값은 덮어쓰기 확인 대상이다', () => {
  const edited = renameDraft(toDraft(part('CPU')), '사용자 보완 CPU')
  assert.equal(planScanApply([edited], scan([part('CPU')])).editedReplaced, 1)

  // API JSON 왕복으로 화면 전용 편집 표시가 사라져도 보완값을 보호해야 한다.
  const saved: PartInput[] = JSON.parse(JSON.stringify(toPartInputs([edited])))
  const reopened = saved.map(toPersistedDraft)
  assert.equal(reopened[0].edited, false)
  assert.equal(reopened[0].displayName, '사용자 보완 CPU')
  assert.equal(planScanApply(reopened, scan([part('CPU')])).editedReplaced, 1)
  // 계획 계산 자체는 원래 입력을 바꾸지 않는다. 확인 취소 시 이 배열을 유지한다.
  assert.equal(reopened[0].displayName, '사용자 보완 CPU')
})

test('저장된 AUTO 용량·수량 보완도 재인식 전에 확인한다', () => {
  const edited = { ...setCapacityBytes(toDraft(part('RAM')), 32 * 1024 ** 3), quantity: 2 }
  const reopened = toPartInputs([edited]).map(toPersistedDraft)
  const plan = planScanApply(reopened, scan([part('RAM', { specs: { capacityBytes: 16 * 1024 ** 3 } })]))
  assert.equal(plan.editedReplaced, 1)
  assert.equal(reopened[0].quantity, 2)
  assert.equal(reopened[0].specs.capacityBytes, 32 * 1024 ** 3)
})

test('새 스캔 반복 반영은 중복을 만들거나 불필요한 확인을 요구하지 않는다', () => {
  const result = scan([
    part('CPU'), part('RAM', { specs: { slot: 'DIMM A' } }),
    part('RAM', { specs: { slot: 'DIMM B' } }), part('STORAGE'), part('STORAGE'),
  ])
  const first = planScanApply(withEmptyRows([]), result)
  const second = planScanApply(first.next, result)
  assert.equal(second.editedReplaced, 0)
  assert.deepEqual(toPartInputs(second.next), result.parts)
})

test('부분 스캔은 빠진 종류와 MANUAL 값을 유지하고 AUTO 종류만 교체한다', () => {
  const manualCpu = part('CPU', { source: 'MANUAL', displayName: '직접 입력 CPU', rawName: null })
  const storedRam = part('RAM', { displayName: '저장된 RAM' })
  const initial = [manualCpu, storedRam, part('CPU')].map(toPersistedDraft)
  const plan = planScanApply(initial, scan([part('CPU', { displayName: '새 스캔 CPU' })]))
  const inputs = toPartInputs(plan.next)
  assert.equal(plan.keptManual, 1)
  assert.equal(plan.editedReplaced, 1)
  assert.deepEqual(inputs.find((item) => item.displayName === manualCpu.displayName), manualCpu)
  assert.deepEqual(inputs.find((item) => item.type === 'RAM'), storedRam)
  assert.equal(inputs.filter((item) => item.source === 'AUTO' && item.type === 'CPU').length, 1)
})

test('모델명 직접 수정은 카탈로그 연결을 해제하면서 AUTO 원문을 보존한다', () => {
  const original = part('CPU')
  const linked = linkCatalog(toDraft(original), { id: 'real-id', modelName: '실제 카탈로그 CPU', type: 'CPU' })
  const renamed = renameDraft(linked, '예시 CPU 모델명')
  assert.equal(renamed.catalogProductId, null)
  assert.equal(renamed.matchStatus, 'UNMATCHED')
  assert.equal(renamed.source, original.source)
  assert.equal(renamed.rawName, original.rawName)
  assert.equal(planScanApply([renamed], scan([original])).editedReplaced, 1)
})

test('실제 RAM 제품 연결은 장착 수량·제원·원문을 유지하고 ID를 저장 요청에 담는다', () => {
  const original = part('RAM', { quantity: 1, specs: { capacityBytes: 16 * 1024 ** 3, slot: 'DIMM A' } })
  const linked = linkCatalog(toDraft(original), { id: 'db-product-id', type: 'RAM', modelName: 'FURY Beast 32GB (2x16GB)' })
  const [request] = toPartInputs([linked])
  assert.equal(request.catalogProductId, 'db-product-id')
  assert.equal(request.matchStatus, 'MATCHED')
  assert.equal(request.quantity, 1)
  assert.deepEqual(request.specs, original.specs)
  assert.equal(request.rawName, original.rawName)
  assert.equal(request.source, 'AUTO')
  const reopened = toPersistedDraft(JSON.parse(JSON.stringify(request)))
  assert.equal(reopened.catalogProductId, request.catalogProductId)
  const unlinked = unlinkCatalog(reopened)
  assert.equal(unlinked.catalogProductId, null)
  assert.equal(unlinked.matchStatus, 'UNMATCHED')
  assert.equal(unlinked.displayName, request.displayName)
  assert.deepEqual(unlinked.specs, original.specs)
})

const ram = { type: 'RAM' as const, id: 'kit', modelName: 'DDR4 16GB' }
const kit = { moduleCount: 2, moduleCapacityBytes: 8 * 1024 ** 3 }
const single = { moduleCount: 1, moduleCapacityBytes: 16 * 1024 ** 3 }

test('새 RAM 행은 한 키트의 장수와 개당 용량을 채우며 저장 후에는 보유한 장치 값을 유지한다', () => {
  const linked = linkCatalog(createManualDraft('RAM'), ram, kit)
  const [request] = toPartInputs([linked])
  assert.equal(request.quantity, 2)
  assert.deepEqual(request.specs, { capacityBytes: kit.moduleCapacityBytes })
  assert.equal('autoQuantity' in request || 'autoCapacityBytes' in request, false)
  const saved = toPersistedDraft(JSON.parse(JSON.stringify(request)))
  const changed = linkCatalog(saved, { ...ram, id: 'single' }, single)
  assert.equal(changed.quantity, 2)
  assert.deepEqual(unlinkCatalog(changed).specs, request.specs)
  const scanned = toDraft(part('RAM', { specs: { slot: 'A1', capacityBytes: null } }))
  assert.deepEqual(linkCatalog(scanned, ram, kit).specs, scanned.specs)
  assert.equal(linkCatalog(scanned, ram, kit).quantity, 1)
})

test('수량과 개당 용량은 따로 보호한다. 기본값을 다시 입력하거나 용량을 지워도 덮지 않는다', () => {
  const draft = createManualDraft('RAM')
  const edited = linkCatalog(setQuantity(draft, 1), ram, kit)
  assert.equal(edited.quantity, 1)
  assert.equal(edited.specs.capacityBytes, kit.moduleCapacityBytes)
  const old = toDraft(part('RAM', { source: 'MANUAL', rawName: null, displayName: '' }))
  assert.equal(linkCatalog(setQuantity(old, 4), ram, kit).specs.capacityBytes, kit.moduleCapacityBytes)
  const changed = linkCatalog(setQuantity(edited, 4), { ...ram, id: 'single' }, single)
  assert.equal(changed.quantity, 4)
  assert.equal(changed.specs.capacityBytes, single.moduleCapacityBytes)
  const typed = setCapacityInput(linkCatalog(draft, ram, kit), '8.0')
  const next = linkCatalog(typed, { ...ram, id: 'single' }, single)
  assert.equal(next.quantity, 1)
  assert.equal(next.specs.capacityBytes, kit.moduleCapacityBytes)
  assert.equal(next.capacityText, '8.0')
  assert.equal(linkCatalog(setCapacityInput(next, ''), ram, kit).specs.capacityBytes, null)
  assert.ok(Number.isNaN(linkCatalog(setCapacityInput(draft, '', true), ram, kit).specs.capacityBytes))
  assert.ok(Number.isNaN(linkCatalog(setQuantity(draft, NaN), ram, kit).quantity))
})

test('연결 해제·직접 입력·모델만 확인·불완전한 제원의 새 제품은 앞선 키트 값을 남기지 않는다', () => {
  const linked = linkCatalog(createManualDraft('RAM'), ram, kit)
  const bad = [{}, { moduleCount: 2 }, { ...kit, moduleCount: 65 }, { ...kit, moduleCount: 1.5 },
    { ...kit, moduleCapacityBytes: -1 }, { ...kit, moduleCapacityBytes: Number.MAX_SAFE_INTEGER }]
  for (const next of [unlinkCatalog(linked), renameDraft(linked, '직접 입력'),
    linkCatalogModel(linked, { ...ram, id: 'model', kind: 'RAM_SPEC_GROUP' }),
    ...bad.map(spec => linkCatalog(linked, { ...ram, id: 'new' }, spec))]) {
    assert.equal(next.quantity, 1)
    assert.equal(getCapacityBytes(next), null)
  }
  const partial = unlinkCatalog(setQuantity(linked, 3))
  assert.equal(partial.quantity, 3)
  assert.equal(getCapacityBytes(partial), null)
  assert.equal(linked.quantity, 2)
})

test('저장장치는 십진 용량만 사용하고 기존 값과 일치하지 않는 제원은 자동 입력하지 않는다', () => {
  const disk = { type: 'STORAGE' as const, id: 'ssd', modelName: '990 PRO 1TB' }
  const spec = { capacityBytes: 1_000_000_000_000, advertisedCapacityGb: 1000, capacityBasis: 'DECIMAL_GB' }
  const linked = linkCatalog(setQuantity(createManualDraft('STORAGE'), 2), disk, spec)
  assert.equal(linked.quantity, 2)
  assert.equal(linked.specs.capacityBytes, 10 ** 12)
  assert.equal(linkCatalog(linked, disk, { advertisedCapacityGb: 512 }).specs.capacityBytes, 512 * 10 ** 9)
  assert.equal(linkCatalog(linked, disk, { advertisedCapacityGb: 1.001 }).specs.capacityBytes, 1_001_000_000)
  for (const bad of [{}, { ...spec, advertisedCapacityGb: 1024 }, { ...spec, capacityBasis: 'GiB' },
      { capacityBytes: 0 }, { capacityBytes: Number.NaN }]) {
    assert.equal(getCapacityBytes(linkCatalog(linked, disk, bad)), null)
  }
  const manual = setCapacityInput(linked, '512')
  assert.equal(linkCatalog(manual, disk, spec).specs.capacityBytes, 512 * 10 ** 9)
  assert.equal(unlinkCatalog(manual).capacityText, '512')
})

test('다른 종류나 ID가 없는 제품은 현재 항목에 연결할 수 없다', () => {
  const draft = toDraft(part('CPU'))
  assert.throws(() => linkCatalog(draft, { id: 'gpu-id', type: 'GPU', modelName: 'RTX 3060' }))
  assert.throws(() => linkCatalog(draft, { id: '', type: 'CPU', modelName: 'Ryzen 5 5600' }))
  assert.equal(draft.catalogProductId, null)
})

test('API 요청에는 화면 전용 key·edited·persisted·capacityText를 보내지 않는다', () => {
  const draft = setCapacityInput(toPersistedDraft(part('RAM')), '16')
  const [request] = toPartInputs([draft])
  assert.deepEqual(Object.keys(request).sort(), Object.keys(part('RAM')).sort())
  assert.equal(request.specs.capacityBytes, 16 * 1024 ** 3)
})

test('반올림되어 0바이트가 되는 작은 용량은 입력을 유지하고 저장을 막는다', () => {
  const draft = setCapacityInput(toDraft(part('STORAGE')), '0.0000000001')
  assert.equal(draft.capacityText, '0.0000000001')
  assert.equal(getCapacityBytes(draft), 0)
  assert.equal(validatePcRequest('검증 PC', toPartInputs([draft])).length, 1)
})

test('빈 용량만 null이고 0·음수·숫자 오류·무한대는 거절한다', () => {
  const original = toDraft(part('RAM'))
  const blank = setCapacityInput(original, '')
  assert.equal(blank.specs.capacityBytes, null)
  assert.deepEqual(validatePcRequest('검증 PC', toPartInputs([blank])), [])

  for (const input of ['0', '-1', 'abc', '1e309']) {
    const invalid = setCapacityInput(original, input)
    assert.equal(validatePcRequest('검증 PC', toPartInputs([invalid])).length, 1, input)
  }
  // 브라우저가 숫자 입력 오류를 빈 value로 전달해도 미확인(null)으로 바꾸지 않는다.
  const badNumber = setCapacityInput(original, '', true)
  assert.ok(Number.isNaN(badNumber.specs.capacityBytes))
  assert.equal(validatePcRequest('검증 PC', toPartInputs([badNumber])).length, 1)
})

test('백엔드와 같이 두 용량 필드의 알려진 값은 유한한 양수여야 한다', () => {
  for (const field of ['capacityBytes', 'vramBytes']) {
    for (const value of [0, -1, NaN, Infinity, -Infinity, '16', false]) {
      assert.equal(validatePcRequest('검증 PC', [part('GPU', { specs: { [field]: value } })]).length, 1)
    }
    for (const value of [null, 1, 16 * 1024 ** 3]) {
      assert.deepEqual(validatePcRequest('검증 PC', [part('GPU', { specs: { [field]: value } })]), [])
    }
  }
})

test('PC 이름·부품 수·수량의 기존 입력 제한도 유지한다', () => {
  assert.equal(validatePcRequest('', [part('CPU')]).length, 1)
  assert.equal(validatePcRequest('a'.repeat(101), [part('CPU')]).length, 1)
  assert.equal(validatePcRequest('검증 PC', []).length, 1)
  assert.equal(validatePcRequest('검증 PC', Array.from({ length: 65 }, () => part('CPU'))).length, 1)
  for (const quantity of [0, 65, 1.5, NaN]) {
    assert.equal(validatePcRequest('검증 PC', [part('CPU', { quantity })]).length, 1)
  }
})

test('비어 있는 기본 슬롯과 변경 없는 저장 PC는 복원 안내를 띄우지 않는다', () => {
  assert.equal(hasRestoredEdits([], withEmptyRows([])), false)
  const original = [part('RAM', { quantity: 2 }), part('CPU', { specs: { cores: 6, logicalProcessors: 12 } })]
  const rows = withEmptyRows(original.map(toPersistedDraft))
  assert.equal(hasRestoredEdits(original, rows), false)
  assert.equal(hasRestoredEdits(original, rows.filter(row => row.type !== 'CPU')), true)
  assert.equal(hasRestoredEdits(original, rows.map(row => row.type === 'RAM' ? { ...row, quantity: 3 } : row)), true)
})

test('이름이 없는 수량·용량은 입력 중으로 표시하고 저장 대상과 구분한다', () => {
  const ram = createManualDraft('RAM')
  assert.equal(isUnnamedPart(ram), false)
  for (const draft of [{ ...ram, quantity: 2 }, { ...ram, quantity: NaN }, setCapacityBytes(ram, 16 * 1024 ** 3)]) {
    assert.equal(isUnnamedPart(draft), true)
    assert.equal(hasRestoredEdits([], [draft]), true)
    assert.deepEqual(toPartInputs([draft]), [])
    assert.equal(isUnnamedPart(renameDraft(draft, 'DDR4 16GB')), false)
  }
})
