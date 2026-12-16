import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import {
  applyCatalogSelection, applyCatalogModelSelection, applyManualSelection, assignSlots, diagramTarget, resolvePickTarget,
  chipLabel, shortPartName, priceTotal, ramLabel, ramModuleViews, slotInfo, slotOfDraft,
} from '../src/features/builder/buildSlots.ts'
import { GPU_BOX, gpuDiagram } from '../src/features/builder/gpuDiagram.ts'
import { renderProducts } from '../src/features/catalog/productRenders.ts'
import { gpuProfiles, isGpuKey } from '../src/features/pc-viewer/gpuProfiles.ts'
import { viewerItems } from '../src/features/pc-viewer/viewerModel.ts'
import { createManualDraft, toPartInputs, withEmptyRows } from '../src/features/pc/partDraft.ts'
import { isPickTarget } from '../src/features/pc/pcFormState.ts'
import type { CatalogDetail, CatalogPriceStatus, CatalogProduct, ReferenceEstimate } from '../src/features/catalog/catalogTypes.ts'
import type { PartDraft } from '../src/features/pc/types.ts'
import type { DetailEntry } from '../src/features/builder/useCatalogDetails.ts'
import { buildCompatibilityRequest, incompatibleByDraft } from '../src/features/builder/compatibility.ts'

const named = (type: PartDraft['type'], displayName: string, extra: Partial<PartDraft> = {}): PartDraft =>
  ({ ...createManualDraft(type), displayName, ...extra })
const product = (type: CatalogProduct['type'], id = 'catalog-1'): CatalogProduct => ({
  id, type, manufacturer: 'Test', modelName: `${type} model`, partNumber: null,
  verificationStatus: 'CORE_VERIFIED', active: true,
  referencePrice: { amountKrw: 140000, status: 'CONFIRMED', updatedAt: '' },
  currentPrice: { amountKrw: 100000, sourceName: '판매처', sourceUrl: 'https://shop.example/p/1', observedAt: '2026-10-06T01:00:00Z' },
  createdAt: '', updatedAt: '',
})
const detail = (type: CatalogProduct['type'], kit?: number, id = 'catalog-1'): CatalogDetail => ({
  product: product(type, id), specification: kit === undefined ? {} : { moduleCount: kit }, sources: [], attributions: [],
})
const gib = 1024 ** 3
const sharedStatus = (overrides: Partial<CatalogPriceStatus> = {}): CatalogPriceStatus => ({
  origin: 'SHARED', lookupStatus: 'OK', freshness: 'FRESH', catalogVersion: 'pilot-2026-10-10-v1',
  checkedAt: '2026-10-10T12:00:00Z', lastSuccessAt: '2026-10-10T11:00:00Z', includedInTotal: true, ...overrides,
})
const estimate = (overrides: Partial<ReferenceEstimate> = {}): ReferenceEstimate => ({
  amountKrw: 80000, basis: 'SIMILAR_PART_ESTIMATE', identityScope: 'SIMILAR_SPEC', saleUnit: 'PRODUCT', moduleCount: null,
  sourceDate: null, reviewedAt: '2026-10-10T12:00:00Z', confidence: 'ESTIMATED', method: 'SPEC_NEIGHBOUR_MEDIAN',
  rangeLowKrw: 60000, rangeHighKrw: 100000, notes: '유사 제원 참고가', sourceQuotes: [{ canonicalId: null,
    modelName: '비교 부품', amountKrw: 100000, sourceName: '판매처', sourceUrl: 'https://shop.example/p/1',
    sourceDate: '2026-10-06', saleUnit: 'PRODUCT', moduleCount: null }], ...overrides,
})

test('구성 합계는 과거 관측과 다른 제품의 추정 금액을 함께 쓰고 같은 제품의 금액은 중복 합산하지 않는다', () => {
  const old = detail('CPU')
  old.product.priceStatus = sharedStatus({ freshness: 'EXPIRED', includedInTotal: false })
  old.product.referenceEstimate = estimate()
  const pending = detail('GPU')
  pending.product.currentPrice = null
  pending.product.referenceEstimate = estimate()
  const lines = [{ draft: named('CPU', 'old'), detail: old }, { draft: named('GPU', 'estimate', { quantity: 2 }), detail: pending }]
  assert.deepEqual(priceTotal(lines), { amountKrw: 260000, pricedItems: 2, unpriced: 0, quantityNeedsCheck: 0 })
  assert.equal(old.product.priceStatus.includedInTotal, false)
  assert.equal(pending.product.currentPrice, null)
})

test('모델만 연결한 부품은 제외하고 확인한 관측이 없는 장애 시 검증된 대체 가격만 합산한다', () => {
  const entry = detail('CPU')
  entry.product.priceStatus = sharedStatus({ lookupStatus: 'UNAVAILABLE', lastSuccessAt: null, includedInTotal: false })
  const lines = [{ draft: named('CPU', 'invalid observation'), detail: entry }]
  assert.equal(priceTotal(lines).pricedItems, 0)
  entry.product.referenceEstimate = estimate()
  assert.equal(priceTotal(lines).amountKrw, 80000)
  const model = named('CPU', 'model only', { catalogModelId: 'model', catalogProductId: null })
  assert.deepEqual(priceTotal([{ draft: model, detail: entry }]), { amountKrw: 0, pricedItems: 0, unpriced: 1, quantityNeedsCheck: 0 })
})

test('RAM 참고가는 원래 키트 단위로 실제 장착 모듈을 환산하며 수량 불일치를 제외한다', () => {
  const kit = detail('RAM', 2)
  kit.product.currentPrice = null
  kit.product.referenceEstimate = estimate({ saleUnit: 'RAM_KIT', moduleCount: 2 })
  assert.equal(priceTotal([{ draft: named('RAM', 'kit', { quantity: 4 }), detail: kit }]).amountKrw, 160000)
  assert.equal(priceTotal([{ draft: named('RAM', 'one module'), detail: kit }]).quantityNeedsCheck, 1)
  kit.product.referenceEstimate.moduleCount = 4
  assert.equal(priceTotal([{ draft: named('RAM', 'unit mismatch', { quantity: 4 }), detail: kit }]).quantityNeedsCheck, 1)
})

test('CPU 이름은 굵은 줄과 작은 줄로 나눈다', () => {
  assert.deepEqual(chipLabel('Ryzen 5 5500GT'), ['RYZEN 5', '5500GT'])
  assert.deepEqual(chipLabel('i5'), ['I5', ''])
})

test('그림용 짧은 부품 이름은 모델명만 남긴다', () => {
  assert.equal(shortPartName('CPU', 'Intel(R) Core(TM) i5-13600KF'), 'i5-13600KF')
  assert.equal(shortPartName('CPU', 'AMD Ryzen 7 9800X3D 8-Core Processor'), 'Ryzen 9800X3D')
  assert.equal(shortPartName('CPU', 'Intel(R) Core(TM) Ultra 7 265K'), 'Ultra 7 265K')
  assert.equal(shortPartName('GPU', 'NVIDIA GeForce RTX 5070 Ti'), 'RTX 5070 Ti')
  assert.equal(shortPartName('GPU', 'NVIDIA GeForce RTX 4070 Ti SUPER'), 'RTX 4070 Ti SUPER')
  assert.equal(shortPartName('GPU', 'AMD Radeon RX 7900 XTX'), 'RX 7900 XTX')
  assert.equal(shortPartName('MOTHERBOARD', 'ASUS PRIME B650M-A WIFI (Rev 1.0)'), 'ASUS PRIME B650M-A WIFI')
  assert.equal(shortPartName('CPU', '알 수 없는 CPU'), '알 수 없는 CPU')
})

const renderedCards = ['ventus1660', 'ventus3080', 'pulse7900', 'pulse9070', 'pulse7600',
  'challengerA580', 'challengerB580', 'ventus'] as const

function gpuEntry(key: typeof renderedCards[number]) {
  const { manufacturer, canonicalId, modelName, partNumber, vramGiB } = renderProducts[key]
  const card = detail('GPU', undefined, 'local-' + key)
  card.product = { ...card.product, manufacturer, canonicalId, modelName, partNumber,
    identityKind: key === 'ventus' ? 'PHYSICAL_VARIANT' : 'LEGACY_UNCLASSIFIED' }
  card.specification = { vramBytes: vramGiB * gib }
  return { status: 'done' as const, detail: card }
}

test('GPU 도면은 3D와 같은 제품의 팬 개수를 쓰고 좌우 대칭으로 카드 안에 배치한다', () => {
  for (const key of renderedCards) {
    const entry = gpuEntry(key)
    const { id, modelName } = entry.detail.product
    const draft = named('GPU', modelName, { catalogProductId: id, matchStatus: 'MATCHED' })
    const entries = { [id]: entry }
    const design = viewerItems([draft], entries, 'user').find(item => item.type === 'GPU')?.design
    assert.ok(isGpuKey(design))
    assert.equal(design, key)
    const diagram = gpuDiagram(draft, entries)
    assert.ok(diagram && diagram.width <= GPU_BOX.w)
    const { width, fanCenters, radius } = diagram
    assert.equal(fanCenters.length, gpuProfiles[design].fans)
    assert.equal(fanCenters[0] + fanCenters.at(-1)!, width)
    assert.ok(fanCenters.every((x, i) => x > radius && x < width - radius && (!i || x - fanCenters[i - 1] > 2 * radius)))
  }
})

test('1660 SUPER에서 3080으로 바꾸면 이전 상세를 재사용하지 않고 조회 후 2팬에서 긴 3팬으로 바뀐다', () => {
  const first = gpuEntry('ventus1660')
  const next = gpuEntry('ventus3080')
  const draft = createManualDraft('GPU')
  const target = { slot: 'GPU' as const, draftKey: draft.key }
  const rows = applyCatalogSelection([draft], target, first.detail.product)
  const changed = applyCatalogSelection(rows, target, next.detail.product)
  const entries = { [first.detail.product.id]: first }
  const replacement = assignSlots(changed).GPU
  assert.equal(gpuDiagram(replacement, entries), undefined)
  const loaded = { ...entries, [next.detail.product.id]: next }
  const before = gpuDiagram(assignSlots(rows).GPU, loaded)
  const after = gpuDiagram(replacement, loaded)
  assert.ok(before && after)
  assert.equal(before.fanCenters.length, 2)
  assert.equal(after.fanCenters.length, 3)
  assert.ok(after.width > before.width)
  const manual = applyManualSelection(changed, target, next.detail.product.modelName)
  assert.equal(gpuDiagram(assignSlots(manual).GPU, loaded), undefined)
})

test('미연결·모델 단독·로딩·조회 오류·제원 불일치는 제품 이름이 같아도 GPU 팬 수를 표시하지 않는다', () => {
  const entry = gpuEntry('ventus1660')
  const { id, modelName } = entry.detail.product
  const draft = named('GPU', modelName, { catalogProductId: id, matchStatus: 'MATCHED' })
  const entries = { [id]: entry }
  assert.equal(gpuDiagram(undefined, entries), undefined)
  assert.equal(gpuDiagram(named('GPU', modelName), entries), undefined)
  assert.equal(gpuDiagram({ ...draft, recognitionLevel: 'MODEL' }, entries), undefined)
  assert.equal(gpuDiagram({ ...draft, specs: { vramBytes: 16 * gib } }, entries), undefined)
  assert.equal(gpuDiagram(draft, { [id]: { status: 'loading' } }), undefined)
  assert.equal(gpuDiagram(draft, { [id]: { status: 'error', message: '조회 실패' } }), undefined)
  assert.equal(gpuDiagram(draft, { [id]: gpuEntry('ventus3080') }), undefined)
  entry.detail.product.canonicalId = 'unknown'
  assert.equal(gpuDiagram(draft, entries), undefined)
})

test('RAM 그림은 실제 장착 수량만 사용하며 카탈로그 묶음 장수를 더하지 않는다', () => {
  const draft = named('RAM', '2-module kit', { quantity: 1, specs: { capacityBytes: 8 * gib } })
  const view = ramModuleViews([draft], () => ({ moduleCount: 2, moduleCapacityBytes: 16 * gib }))
  assert.equal(view.installedCount, 1)
  assert.equal(view.modules.length, 1)
  assert.deepEqual(view.modules[0].label, ['8GB', ''])
  assert.equal(toPartInputs([draft])[0].quantity, 1)
})

test('서로 다른 RAM 모듈은 각 항목의 용량으로 표시하고 첫 두 개만 그린다', () => {
  const first = named('RAM', 'A', { specs: { capacityBytes: 8 * gib, memoryType: 'DDR4' } })
  const second = named('RAM', 'B', { quantity: 3, specs: { capacityBytes: 16 * gib, memoryType: 'DDR4' } })
  const view = ramModuleViews([first, second], () => null)
  assert.equal(view.installedCount, 4)
  assert.deepEqual(view.modules.map((module) => module.label), [['8GB', 'DDR4'], ['16GB', 'DDR4']])
  assert.deepEqual(view.modules.map((module) => module.name), ['A', 'B'])
})

test('RAM 용량은 미확인과 잘못된 입력을 구분하고 소수 용량을 반올림해 단정하지 않는다', () => {
  assert.deepEqual(ramLabel({ capacityBytes: null }, { moduleCapacityBytes: 8 * gib, memoryType: 'DDR4' }), ['8GB', 'DDR4'])
  assert.deepEqual(ramLabel({ capacityBytes: 0 }, { moduleCapacityBytes: 8 * gib }), ['용량 미확인', ''])
  assert.deepEqual(ramLabel({ capacityBytes: 0.5 * gib }), ['0.5GB', ''])
  assert.deepEqual(ramLabel(null), ['용량 미확인', ''])
  const invalid = named('RAM', 'invalid', { quantity: Number.NaN })
  assert.deepEqual(ramModuleViews([invalid], () => null), { modules: [], installedCount: 0 })
})

test('저장장치는 실제 SSD/HDD 종류를 추정하지 않고 위치 이름으로 표시한다', () => {
  const first = named('STORAGE', 'A SSD')
  const second = named('STORAGE', 'B SSD', { visualSlot: 'HDD' })
  const extra = named('STORAGE', 'C')
  const drafts = [createManualDraft('CPU'), named('GPU', 'RTX'), first, second, extra]
  const slots = assignSlots(drafts)
  assert.equal(slots.CPU, undefined)
  assert.equal(slots.GPU?.displayName, 'RTX')
  assert.equal(slots.SSD, first)
  assert.equal(slots.HDD, second)
  assert.equal(slotInfo('SSD').label, '저장장치 1')
  assert.equal(slotInfo('HDD').label, '저장장치 2')
  assert.equal(slotOfDraft(drafts, second), 'HDD')
  assert.equal(slotOfDraft(drafts, extra), 'SSD')
})

test('구성 합계는 일반 부품의 장치 수를 곱하고 없는 가격은 따로 센다', () => {
  const confirmed = detail('MONITOR')
  const pending = detail('GPU')
  pending.product.currentPrice = null
  assert.deepEqual(priceTotal([
    { draft: named('MONITOR', 'monitor', { quantity: 2 }), detail: confirmed },
    { draft: named('GPU', 'gpu'), detail: pending },
    { draft: named('CPU', 'unlinked'), detail: null },
  ]), { amountKrw: 200000, pricedItems: 1, unpriced: 2, quantityNeedsCheck: 0 })
})

test('이전 기준가격 필드만으로 구성 합계를 산정하지 않는다', () => {
  const legacy = detail('CPU')
  legacy.product.currentPrice = null
  assert.deepEqual(priceTotal([{ draft: named('CPU', 'cpu'), detail: legacy }]), {
    amountKrw: 0, pricedItems: 0, unpriced: 1, quantityNeedsCheck: 0,
  })
})

test('최근 관측과 오래된 관측, 만료·장애 시 남아 있는 유효한 관측은 같은 합계에 반영한다', () => {
  const lines = (['FRESH', 'STALE', 'EXPIRED'] as const).map((freshness) => {
    const entry = detail('GPU', undefined, freshness)
    entry.product.priceStatus = sharedStatus({ freshness, includedInTotal: freshness !== 'EXPIRED' })
    return { draft: named('GPU', freshness), detail: entry }
  })
  const unavailable = detail('CPU')
  unavailable.product.priceStatus = sharedStatus({ lookupStatus: 'UNAVAILABLE', includedInTotal: false })
  lines.push({ draft: named('CPU', 'last cached price'), detail: unavailable })
  assert.deepEqual(priceTotal(lines), { amountKrw: 400000, pricedItems: 4, unpriced: 0, quantityNeedsCheck: 0 })
  assert.equal(lines[0].detail.product.currentPrice?.observedAt, '2026-10-06T01:00:00Z')
})

test('중앙 미확인·미등록·장애와 잘못된 합계 포함 플래그는 0원 가격으로 산정하지 않는다', () => {
  for (const lookupStatus of ['NO_PRICE', 'UNKNOWN_PRODUCT', 'UNAVAILABLE'] as const) {
    const entry = detail('CPU')
    entry.product.currentPrice = null
    entry.product.priceStatus = sharedStatus({ lookupStatus, freshness: 'NO_PRICE', includedInTotal: false })
    assert.deepEqual(priceTotal([{ draft: named('CPU', lookupStatus), detail: entry }]), {
      amountKrw: 0, pricedItems: 0, unpriced: 1, quantityNeedsCheck: 0,
    })
  }
  for (const overrides of [{ freshness: 'EXPIRED' as const }, { lookupStatus: 'UNAVAILABLE' as const },
    { catalogVersion: null }, { lastSuccessAt: null }]) {
    const entry = detail('CPU')
    entry.product.priceStatus = sharedStatus(overrides)
    assert.equal(priceTotal([{ draft: named('CPU', 'bad flag'), detail: entry }]).pricedItems, 0)
  }
})

test('범위 밖 로컬 가격과 이전 응답의 가격 합계는 그대로 유지한다', () => {
  const local = detail('GPU')
  local.product.priceStatus = { origin: 'LOCAL', lookupStatus: 'NOT_IN_SCOPE', freshness: null,
    catalogVersion: null, checkedAt: null, lastSuccessAt: null, includedInTotal: true }
  const legacy = detail('CPU')
  legacy.product.priceStatus = null
  assert.deepEqual(priceTotal([{ draft: named('GPU', 'local'), detail: local }, { draft: named('CPU', 'legacy'), detail: legacy }]),
    { amountKrw: 200000, pricedItems: 2, unpriced: 0, quantityNeedsCheck: 0 })
})

test('RAM은 관측 시점과 무관하게 실제 모듈 수를 키트로 환산하며 모델만 확인한 항목은 제외한다', () => {
  const kit = detail('RAM', 2)
  kit.product.priceStatus = sharedStatus({ freshness: 'STALE' })
  const draft = named('RAM', 'kit', { quantity: 2, catalogProductId: kit.product.id })
  assert.deepEqual(priceTotal([{ draft, detail: kit }]), { amountKrw: 100000, pricedItems: 1, unpriced: 0, quantityNeedsCheck: 0 })
  kit.product.priceStatus = sharedStatus({ freshness: 'EXPIRED', includedInTotal: false })
  assert.deepEqual(priceTotal([{ draft, detail: kit }]), { amountKrw: 100000, pricedItems: 1, unpriced: 0, quantityNeedsCheck: 0 })
  kit.product.priceStatus = sharedStatus()
  const modelOnly = { ...draft, catalogProductId: null, catalogModelId: 'model-only', recognitionLevel: 'MODEL' as const }
  assert.deepEqual(priceTotal([{ draft: modelOnly, detail: kit }]), { amountKrw: 0, pricedItems: 0, unpriced: 1, quantityNeedsCheck: 0 })
})

test('같은 RAM 제품의 여러 행은 모듈 합계를 판매 묶음 수로 환산한다', () => {
  const kit = detail('RAM', 2)
  assert.deepEqual(priceTotal([
    { draft: named('RAM', 'module A'), detail: kit },
    { draft: named('RAM', 'module B'), detail: kit },
  ]), { amountKrw: 100000, pricedItems: 2, unpriced: 0, quantityNeedsCheck: 0 })
  assert.equal(priceTotal([{ draft: named('RAM', '4 modules', { quantity: 4 }), detail: kit }]).amountKrw, 200000)
})

test('같은 RAM 상품을 여러 행에 나눠 담고 묶음이 맞지 않으면 모든 해당 항목을 수량 확인으로 센다', () => {
  const kit = detail('RAM', 2)
  assert.deepEqual(priceTotal([
    { draft: named('RAM', '첫 항목'), detail: kit },
    { draft: named('RAM', '둘째 항목', { quantity: 2 }), detail: kit },
    { draft: named('CPU', 'cpu'), detail: detail('CPU') },
  ]), { amountKrw: 100000, pricedItems: 1, unpriced: 0, quantityNeedsCheck: 2 })
})

test('RAM 묶음이 맞지 않거나 모르면 가격을 임의로 나누거나 올림하지 않는다', () => {
  for (const kit of [detail('RAM', 2), detail('RAM')]) {
    assert.deepEqual(priceTotal([{ draft: named('RAM', 'one module'), detail: kit }]), {
      amountKrw: 0, pricedItems: 0, unpriced: 0, quantityNeedsCheck: 1,
    })
  }
  const differentKits = [detail('RAM', 2, 'A'), detail('RAM', 2, 'B')]
  assert.equal(priceTotal(differentKits.map((kit) => ({ draft: named('RAM', kit.product.id), detail: kit }))).quantityNeedsCheck, 2)
  assert.deepEqual(priceTotal([{ draft: named('MONITOR', 'invalid', { quantity: Number.NaN }), detail: detail('MONITOR') }]), {
    amountKrw: 0, pricedItems: 0, unpriced: 0, quantityNeedsCheck: 1,
  })
})

test('빈 배치도에서 키트 하나를 확정하면 RAM 두 장을 한 행에 넣고 가격은 한 번만 계산한다', () => {
  const entry = detail('RAM', 2)
  entry.specification.moduleCapacityBytes = 8 * gib
  const rows = applyCatalogSelection([], diagramTarget([], 'RAM'), entry.product, entry.specification)
  const installed = ramModuleViews(rows, () => null)
  assert.equal(installed.installedCount, 2)
  assert.deepEqual(installed.modules.map(item => item.label[0]), ['8GB', '8GB'])
  const [draft] = rows.filter(item => item.type === 'RAM')
  assert.equal(draft.quantity, 2)
  assert.equal(toPartInputs(rows).length, 1)
  assert.deepEqual(priceTotal([{ draft, detail: entry }]), {
    amountKrw: 100000, pricedItems: 1, unpriced: 0, quantityNeedsCheck: 0,
  })
})

test('카탈로그 연결은 최신 수량·수집 원문·용량을 유지하고 같은 자리의 행을 갱신한다', () => {
  const original = named('RAM', 'raw RAM', { source: 'AUTO', rawName: 'raw RAM', quantity: 2,
    specs: { capacityBytes: 8 * gib } })
  const next = applyCatalogSelection([original], { slot: 'RAM', draftKey: original.key }, product('RAM'))
  assert.equal(next.length, 1)
  assert.equal(next[0].key, original.key)
  assert.equal(next[0].quantity, 2)
  assert.equal(next[0].source, 'AUTO')
  assert.equal(next[0].rawName, 'raw RAM')
  assert.deepEqual(next[0].specs, original.specs)
  assert.equal(next[0].catalogProductId, 'catalog-1')
  assert.equal(original.catalogProductId, null)
})

test('검색 대상 행을 지우거나 재스캔하면 이전 검색 결과로 새 행을 만들지 않는다', () => {
  const removed = named('RAM', 'removed')
  const current = withEmptyRows([named('RAM', 'new scan')])
  assert.equal(applyCatalogSelection(current, { slot: 'RAM', draftKey: removed.key }, product('RAM')), current)
  assert.equal(applyCatalogSelection(current, { slot: 'CPU', draftKey: null }, product('RAM')), current)
})

test('구버전 배치도 검색창도 현재 표시한 입력 행에만 적용한다', () => {
  const rows = [named('CPU', '기존 CPU'), named('RAM', 'A'), named('RAM', 'B')]
  for (const slot of ['CPU', 'RAM'] as const) {
    const legacy = { slot, draftKey: null }
    assert.equal(isPickTarget(legacy), true)
    const restored = resolvePickTarget(rows, legacy)
    assert.equal(restored.draftKey, rows.find(row => row.type === slot)?.key)
    assert.equal(isPickTarget(restored), true)
    assert.equal(isPickTarget({ ...restored, diagramIndex: 2 }), false)
    assert.deepEqual(applyManualSelection(rows, legacy, '교체'), applyManualSelection(rows, restored, '교체'))
    assert.equal(applyManualSelection(rows.slice(2), restored, '교체')[0], rows[2])
  }
})

test('두 RAM 모듈의 위치를 원래 입력 행에 연결하고 같은 행의 수량 2개도 구분한다', () => {
  const first = named('RAM', 'A')
  const second = named('RAM', 'B', { specs: { capacityBytes: 16 * gib } })
  const rows = [first, second]
  const target = diagramTarget(rows, 'RAM', 1)
  assert.equal(target.draftKey, second.key)
  const next = applyCatalogSelection(rows, target, product('RAM'))
  assert.equal(next[0], first)
  assert.equal(next[1].key, second.key)
  assert.equal(next[1].specs.capacityBytes, 16 * gib)
  assert.equal(next[1].catalogProductId, 'catalog-1')
  const pair = [{ ...first, quantity: 2 }]
  const pairView = ramModuleViews(pair, () => null)
  assert.deepEqual(pairView.modules.map(module => module.draftKey), [first.key, first.key])
  assert.notEqual(pairView.modules[0].key, pairView.modules[1].key)
  const changed = applyManualSelection(pair, diagramTarget(pair, 'RAM', 1), '새 메모리')
  assert.equal(changed.length, 1)
  assert.equal(changed[0].quantity, 2)
  assert.equal(changed[0].displayName, '새 메모리')
})

test('비어 있는 RAM 자리는 첫 장치를 보존하고 별도 행을 쓰거나 만든다', () => {
  const first = named('RAM', 'A')
  const empty = named('RAM', '', { specs: { capacityBytes: 8 * gib } })
  assert.equal(diagramTarget([createManualDraft('RAM'), empty], 'RAM', 1).draftKey, empty.key)
  for (const rows of [[first], [first, empty]]) {
    const target = diagramTarget(rows, 'RAM', 1)
    const next = applyCatalogModelSelection(rows, target, {
      type: 'RAM', id: 'spec', canonicalId: 'ram-spec', modelName: 'DDR4', manufacturer: 'Test',
      role: 'UNASSIGNED', kind: 'RAM_SPEC_GROUP', verificationStatus: 'PARTIAL',
      family: null, series: null, createdAt: '', updatedAt: '',
    }).filter(draft => draft.type === 'RAM')
    assert.equal(next.length, 2)
    assert.equal(next[0], first)
    assert.equal(next[1].catalogModelId, 'spec')
    assert.equal(next[1].recognitionLevel, 'SPEC_GROUP')
    assert.equal(next[1].catalogProductId, null)
    if (rows.length === 2) {
      assert.equal(next[1].key, empty.key)
      assert.equal(next[1].specs.capacityBytes, 8 * gib)
    }
  }
})

test('배치도에서 연 저장장치도 검색 시작 시점의 키와 위치를 지킨다', () => {
  const empty = createManualDraft('STORAGE')
  const target = diagramTarget([empty], 'HDD')
  assert.equal(target.draftKey, empty.key)
  const first = applyManualSelection([empty], target, '디스크 A')
  assert.equal(assignSlots(first).HDD?.key, empty.key)
  const edit = diagramTarget(first, 'HDD')
  assert.equal(edit.draftKey, first[0].key)
  const replaced = [named('STORAGE', '디스크 B', { visualSlot: 'HDD' })]
  assert.equal(applyCatalogSelection(replaced, edit, product('STORAGE')), replaced)
  assert.equal(applyManualSelection(replaced, edit, '새 디스크'), replaced)
  const wrongType = [{ ...first[0], type: 'RAM' as const }]
  assert.equal(applyManualSelection(wrongType, edit, '새 디스크'), wrongType)
  assert.equal('visualSlot' in toPartInputs(first)[0], false)
})

test('직접 입력 확정은 잘못된 이름을 거부하고 검출 원문·수량을 보존하며 이전 연결과 충돌 VRAM을 지운다', () => {
  const gpu = named('GPU', 'RTX 3060 12GB', {
    source: 'AUTO', rawName: 'NVIDIA RTX 3060', matchStatus: 'MATCHED', catalogProductId: 'old',
    recognitionLevel: 'PHYSICAL_VARIANT', catalogModelId: 'old-model', specs: { vramBytes: 12 * gib },
  })
  const rows = [gpu]
  const target = diagramTarget(rows, 'GPU')
  assert.equal(applyManualSelection(rows, target, '  '), rows)
  assert.equal(applyManualSelection(rows, target, 'a'.repeat(256)), rows)
  assert.equal(applyManualSelection(rows, target, 'a'.repeat(255))[0].displayName.length, 255)
  const [next] = applyManualSelection(rows, target, ' RTX 3060 8GB ')
  assert.equal(next.displayName, 'RTX 3060 8GB')
  assert.equal(next.source, gpu.source)
  assert.equal(next.rawName, gpu.rawName)
  assert.equal(next.quantity, gpu.quantity)
  assert.equal(next.catalogProductId, null)
  assert.equal(next.catalogModelId, null)
  assert.equal(next.recognitionLevel, null)
  assert.equal(next.matchStatus, 'UNMATCHED')
  assert.equal(next.specs.vramBytes, null)
})

test('빈 자리는 기존 빈 행을 사용하고 다음 선택은 같은 행을 교체한다', () => {
  const current = withEmptyRows([])
  const empty = current.find((draft) => draft.type === 'STORAGE')!
  const first = applyCatalogSelection(current, { slot: 'HDD', draftKey: null }, product('STORAGE', 'first'))
  const linked = first.find((draft) => draft.key === empty.key)!
  assert.equal(linked.visualSlot, 'HDD')
  const second = applyCatalogSelection(first, { slot: 'HDD', draftKey: null }, product('STORAGE', 'second'))
  assert.equal(second.filter((draft) => draft.type === 'STORAGE').length, 1)
  assert.equal(second.find((draft) => draft.key === empty.key)?.catalogProductId, 'second')
  assert.equal('visualSlot' in toPartInputs(second)[0], false)
})

// 실제 훅 코드를 실행하고 React 상태·효과만 대체해 요청 취소와 재시도를 확인한다.
function detailHookHarness() {
  type Effect = { callback: () => void | (() => void); deps: unknown[]; cleanup?: () => void }
  type Pending = { id: string; signal: AbortSignal; resolve: (value: CatalogDetail) => void; reject: (error: Error) => void }
  const values: unknown[] = []
  const effects = new Map<number, Effect>()
  const scheduled = new Set<number>()
  const requests: Pending[] = []
  let index = 0
  const react = {
    useRef(initial: unknown) {
      const slot = index++
      return values[slot] ??= { current: initial }
    },
    useState(initial: unknown) {
      const slot = index++
      if (!(slot in values)) values[slot] = initial
      return [values[slot], (next: unknown) => {
        values[slot] = typeof next === 'function' ? next(values[slot]) : next
      }]
    },
    useCallback(callback: unknown) { index++; return callback },
    useEffect(callback: Effect['callback'], deps: unknown[]) {
      const slot = index++
      const previous = effects.get(slot)
      if (!previous || deps.some((value, i) => value !== previous.deps[i])) {
        effects.set(slot, { callback, deps, cleanup: previous?.cleanup })
        scheduled.add(slot)
      }
    },
  }
  const code = ts.transpileModule(readFileSync(new URL('../src/features/builder/useCatalogDetails.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} as Record<string, unknown> }
  const require = (name: string) => name === 'react' ? react : {
    catalogClient: { get: (id: string, signal: AbortSignal) => new Promise<CatalogDetail>((resolve, reject) => {
      requests.push({ id, signal, resolve, reject })
    }) },
  }
  new Function('require', 'exports', 'module', code)(require, module.exports, module)
  const hookFunction = module.exports.useCatalogDetails as (ids: string[]) => {
    entries: Record<string, DetailEntry>; retry: (id: string) => void; refreshAll: () => void,
  }
  function render(ids = ['catalog-1']) {
    index = 0
    const result = hookFunction(ids)
    for (const slot of scheduled) {
      const effect = effects.get(slot)!
      effect.cleanup?.()
      const cleanup = effect.callback()
      effect.cleanup = typeof cleanup === 'function' ? cleanup : undefined
    }
    scheduled.clear()
    return result
  }
  function strictReplay() {
    for (const effect of effects.values()) effect.cleanup?.()
    for (const effect of effects.values()) {
      const cleanup = effect.callback()
      effect.cleanup = typeof cleanup === 'function' ? cleanup : undefined
    }
  }
  return { render, strictReplay, requests }
}

test('가격·제원 조회 실패 후 다시 조회하면 오류를 지우고 최신 응답을 표시한다', async () => {
  const h = detailHookHarness()
  h.render()
  h.requests[0].reject(new Error('temporary failure'))
  await new Promise((resolve) => setImmediate(resolve))
  let view = h.render()
  assert.equal(view.entries['catalog-1'].status, 'error')
  view.retry('catalog-1')
  view = h.render()
  assert.equal(view.entries['catalog-1'].status, 'loading')
  assert.equal(h.requests.length, 2)
  h.requests[1].resolve(detail('CPU'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.render().entries['catalog-1'].status, 'done')
})

test('가격 새로고침은 연결된 제품을 한 번씩 다시 조회하고 갱신된 현재가를 반환한다', async () => {
  const h = detailHookHarness()
  h.render(['catalog-1', 'catalog-1'])
  assert.equal(h.requests.length, 1)
  h.requests[0].resolve(detail('CPU'))
  await new Promise((resolve) => setImmediate(resolve))
  const view = h.render(['catalog-1', 'catalog-1'])
  assert.equal(view.entries['catalog-1'].status, 'done')
  view.refreshAll()
  assert.equal(h.render(['catalog-1']).entries['catalog-1'].status, 'loading')
  assert.equal(h.requests.length, 2)
  const changed = detail('CPU')
  changed.product.currentPrice!.amountKrw = 90000
  h.requests[1].resolve(changed)
  await new Promise((resolve) => setImmediate(resolve))
  const refreshed = h.render(['catalog-1']).entries['catalog-1']
  assert.equal(refreshed.status, 'done')
  if (refreshed.status === 'done') assert.equal(refreshed.detail.product.currentPrice?.amountKrw, 90000)
})

test('StrictMode 재실행은 취소한 요청을 다시 보내고 이전 성공 응답을 무시한다', async () => {
  const h = detailHookHarness()
  h.render()
  h.strictReplay()
  assert.equal(h.requests.length, 2)
  assert.equal(h.requests[0].signal.aborted, true)
  const latest = detail('CPU')
  latest.product.modelName = 'latest'
  h.requests[1].resolve(latest)
  await new Promise((resolve) => setImmediate(resolve))
  h.requests[0].resolve(detail('CPU'))
  await new Promise((resolve) => setImmediate(resolve))
  const entry = h.render().entries['catalog-1']
  assert.equal(entry.status, 'done')
  if (entry.status === 'done') assert.equal(entry.detail.product.modelName, 'latest')
})

test('호환성 검사 요청은 연결된 CPU·메인보드·RAM이 있을 때만 만들고, 불가 판정만 해당 행에 표시한다', () => {
  assert.equal(buildCompatibilityRequest(withEmptyRows([named('CPU', '직접 입력 CPU')])), null)
  const cpu = named('CPU', 'CPU', { catalogProductId: 'cpu-1' })
  const board = named('MOTHERBOARD', '보드', { catalogProductId: 'board-1' })
  const ram1 = named('RAM', '램1', { catalogProductId: 'ram-1', quantity: 2 })
  const ramBad = named('RAM', '수량 오류', { quantity: NaN })
  const ram2 = named('RAM', '램2', { catalogProductId: 'ram-2', quantity: 1 })
  const drafts = withEmptyRows([cpu, board, ram1, ramBad, ram2])
  assert.deepEqual(buildCompatibilityRequest(drafts), {
    cpuProductId: 'cpu-1', motherboardProductId: 'board-1',
    ram: [{ catalogProductId: 'ram-1', quantity: 2 }, { catalogProductId: 'ram-2', quantity: 1 }],
  })
  const warnings = incompatibleByDraft(drafts, { status: 'INCOMPATIBLE', checks: [
    { code: 'CPU_SOCKET', status: 'INCOMPATIBLE', message: '소켓 다름', affectedFields: ['cpuProductId', 'motherboardProductId'] },
    { code: 'MOTHERBOARD_RAM_TYPE_1', status: 'INCOMPATIBLE', message: 'DDR 다름', affectedFields: ['motherboardProductId', 'ram[1].catalogProductId'] },
    { code: 'CPU_BIOS', status: 'NEEDS_CHECK', message: 'BIOS 확인', affectedFields: ['cpuProductId'] },
  ] })
  assert.deepEqual(warnings.get(cpu.key), ['소켓 다름'])
  assert.deepEqual(warnings.get(board.key), ['소켓 다름', 'DDR 다름'])
  assert.deepEqual(warnings.get(ram2.key), ['DDR 다름'])
  assert.equal(warnings.has(ram1.key), false)
  assert.equal(warnings.has(ramBad.key), false)
})
