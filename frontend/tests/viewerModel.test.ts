import assert from 'node:assert/strict'
import test from 'node:test'
import type { DetailEntry } from '../src/features/builder/useCatalogDetails.ts'
import type { CatalogProduct } from '../src/features/catalog/catalogTypes.ts'
import type { PartInput, PartType } from '../src/features/pc-scan/types.ts'
import { availableParts, viewerItems, type ProductDesign, type ViewItem } from '../src/features/pc-viewer/viewerModel.ts'

// 2026-10-10 카탈로그 식별 목록과 2026-10-11 파워·케이스 검토 목록의 물리 제품이다.
// 각 PC의 DB 상품 번호와 제품 공통 식별자는 의도적으로 다르게 설정한다.
const variants = {
  ventus: ['GPU', 'c9cdf3a7-9d2b-3742-bc00-4906b0dddeef', 'G5060-8V2C', 'MSI', 'GeForce RTX 5060 8G VENTUS 2X OC'],
  pulse: ['GPU', '74721e70-72ea-3613-8e19-4455485a72e3', '11350-03-20G', 'Sapphire', 'PULSE Radeon RX 9060 XT OC 16GB'],
  mag: ['PSU', 'b398c8d7-2959-398b-90ac-136b4d00ee1c', null, 'MSI', 'MAG A650BN'],
  pro: ['STORAGE', '3439a6e8-ac3e-36ee-b8a6-541c2fc9e234', 'MZ-V9P1T0BW', 'Samsung', '990 PRO 1TB'],
} as const satisfies Record<ProductDesign, readonly [PartType, string, string | null, string, string]>

function part(type: PartType, values: Partial<PartInput> = {}): PartInput {
  return { type, displayName: type, source: 'MANUAL', rawName: null, quantity: 1,
    matchStatus: 'UNMATCHED', catalogProductId: null, specs: {}, ...values }
}

function linked(key: ProductDesign, changes: Partial<CatalogProduct> = {}) {
  const [type, canonicalId, partNumber, manufacturer, modelName] = variants[key]
  const id = 'db-' + key
  const timestamp = '2026-10-11T00:00:00Z'
  const product: CatalogProduct = {
    id, type, canonicalId, partNumber, manufacturer, modelName, identityKind: 'PHYSICAL_VARIANT',
    verificationStatus: 'PARTIAL', active: false, currentPrice: null, createdAt: timestamp, updatedAt: timestamp,
    referencePrice: { amountKrw: null, status: 'UNCONFIRMED', updatedAt: timestamp }, ...changes,
  }
  const row = part(type, { displayName: modelName, catalogProductId: id, matchStatus: 'MATCHED' })
  const entry: DetailEntry = { status: 'done', detail: { product, specification: {}, sources: [], attributions: [] } }
  return { id, row, entry, entries: { [id]: entry } }
}

function item(items: ViewItem[], type: PartType) {
  const found = items.find(candidate => candidate.type === type)
  assert.ok(found, type)
  return found
}

test('카탈로그 물리 제품 4종은 정확한 공통 식별자·품번·부품 종류가 일치할 때만 대응한다', () => {
  for (const design of Object.keys(variants) as ProductDesign[]) {
    const [type, canonicalId, sku] = variants[design]
    const { row, entries } = linked(design)
    const model = item(viewerItems([row], entries, 'user'), type)
    assert.equal(model.design, design)
    assert.equal(model.product?.canonicalId, canonicalId)
    assert.equal(model.product?.sku, sku)
    assert.equal(model.product?.type, type)
    assert.ok(model.product?.source.startsWith('https://'))
    assert.equal(model.contextOnly, false)

    const overrides: Partial<CatalogProduct>[] = [
      { id: 'previous-request' }, { type: 'CPU' }, { identityKind: 'MODEL_REFERENCE' },
      { identityKind: 'LEGACY_UNCLASSIFIED' }, { identityKind: undefined }, { canonicalId: null },
      { canonicalId: design === 'ventus' ? variants.pulse[1] : variants.ventus[1] },
      { partNumber: sku === null ? 'MAG A650BN PCIE5 II' : null },
      { partNumber: design === 'pro' ? 'MZ-V9P1T0CW' : 'other-sku' },
    ]
    for (const override of overrides) {
      const fallback = item(viewerItems([row], linked(design, override).entries, 'user'), type)
      assert.equal(fallback.design, undefined, JSON.stringify(override))
      assert.equal(fallback.product, undefined)
      assert.equal(fallback.name, row.displayName)
    }
  }
})

test('동일 이름의 미연결·모델 단독·조회 중·조회 실패 부품에는 제품별 형상을 적용하지 않는다', () => {
  const { id, row, entries } = linked('ventus')
  const modelOnly = part('GPU', { displayName: row.displayName, catalogModelId: id, recognitionLevel: 'MODEL' })
  for (const value of [modelOnly, { ...row, catalogProductId: null }, { ...row, matchStatus: 'UNMATCHED' as const },
    { ...row, recognitionLevel: 'MODEL' as const }, { ...row, recognitionLevel: 'SPEC_GROUP' as const }]) {
    assert.equal(item(viewerItems([value], entries, 'user'), 'GPU').design, undefined)
  }
  const unresolved: Record<string, DetailEntry>[] = [{}, { [id]: { status: 'loading' } }, { [id]: { status: 'error', message: '조회 실패' } }]
  for (const pending of unresolved) {
    assert.equal(item(viewerItems([row], pending, 'user'), 'GPU').design, undefined)
  }
})

test('모니터와 공백 항목은 내부 구성에서 제외하고 빠진 케이스와 보드만 위치 예시로 채운다', () => {
  const empty = [part('MONITOR'), part('CPU', { displayName: '  ' })]
  assert.deepEqual(availableParts(empty), [])
  for (const rows of [[], empty]) {
    const scene = viewerItems(rows, {}, 'user')
    assert.deepEqual(scene.map(entry => entry.type).sort(), ['CASE', 'MOTHERBOARD'])
    assert.ok(scene.every(entry => entry.contextOnly && entry.note && !entry.product))
  }
  const scene = viewerItems([...empty, part('CASE'), part('CPU', { displayName: '  Core i5  ' })], {}, 'user')
  assert.equal(scene.length, 3)
  assert.equal(item(scene, 'CASE').contextOnly, false)
  assert.equal(item(scene, 'MOTHERBOARD').contextOnly, true)
  assert.equal(item(scene, 'CPU').name, 'Core i5')
})

test('예시 두 구성은 선택한 GPU와 공통 파워·SSD를 표시하고 사용자 입력과 카탈로그를 보존한다', () => {
  const { row, entries } = linked('pulse')
  const rows = [row, part('RAM', { quantity: 3 })]
  const original = structuredClone({ rows, entries })
  for (const design of ['ventus', 'pulse'] as const) {
    const scene = viewerItems(rows, entries, design)
    assert.equal(scene.length, 8)
    assert.ok(scene.every(entry => !entry.contextOnly))
    assert.equal(item(scene, 'GPU').design, design)
    assert.equal(item(scene, 'PSU').design, 'mag')
    assert.equal(item(scene, 'STORAGE').design, 'pro')
    assert.equal(item(scene, 'RAM').count, 2)
  }
  const restored = viewerItems(rows, entries, 'user')
  assert.equal(item(restored, 'GPU').design, 'pulse')
  assert.equal(item(restored, 'RAM').count, 3)
  assert.deepEqual({ rows, entries }, original)
})

test('실제 장착 수량을 기준으로 RAM 4개와 SSD 1개까지만 표시하고 원본 행별 용량·수량을 유지한다', () => {
  const rows = [
    part('RAM', { quantity: 2, specs: { capacityBytes: 8 * 2 ** 30, moduleCount: 2 } }),
    part('RAM', { quantity: 4, specs: { capacityBytes: 16 * 2 ** 30 } }),
    part('STORAGE', { quantity: 2, specs: { capacityBytes: 1e12 } }),
  ]
  const original = structuredClone(rows)
  const single = item(viewerItems([rows[0]], {}, 'user'), 'RAM')
  assert.equal(single.count, 2)
  assert.equal(single.note, undefined)
  const scene = viewerItems(rows, {}, 'user')
  assert.equal(item(scene, 'RAM').count, 4)
  assert.match(item(scene, 'RAM').note ?? '', /6개.*4개/)
  assert.equal(item(scene, 'STORAGE').count, 1)
  assert.match(item(scene, 'STORAGE').note ?? '', /2개.*1개/)
  assert.deepEqual(rows, original)
})

test('서로 다른 저장장치가 있으면 표시한 첫 장치의 식별 정보만 사용한다', () => {
  const { row, entries } = linked('pro')
  const other = part('STORAGE', { displayName: '다른 SSD' })
  const generic = item(viewerItems([other, row], entries, 'user'), 'STORAGE')
  assert.equal(generic.name, other.displayName)
  assert.equal(generic.design, undefined)
  const matched = item(viewerItems([row, other], entries, 'user'), 'STORAGE')
  assert.equal(matched.design, 'pro')
  assert.equal(matched.count, 1)
  assert.match(matched.note ?? '', /2개.*1개/)
})

test('수량이 비정상인 RAM을 정상 값으로 추정하지 않고 예시 한 개만 표시한다', () => {
  const max = item(viewerItems([part('RAM', { quantity: 64 })], {}, 'user'), 'RAM')
  assert.equal(max.count, 4)
  assert.match(max.note ?? '', /64개.*4개/)
  for (const quantity of [0, -1, 2.5, 65, NaN, Infinity]) {
    const row = part('RAM', { quantity })
    const ram = item(viewerItems([row], {}, 'user'), 'RAM')
    assert.equal(ram.count, 1)
    assert.match(ram.note ?? '', /수량.*예시/)
    assert.ok(Object.is(row.quantity, quantity))
  }
})
