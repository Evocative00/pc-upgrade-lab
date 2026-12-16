import assert from 'node:assert/strict'
import test from 'node:test'
import type { CatalogDetail, CatalogPriceStatus, ReferenceEstimate } from '../src/features/catalog/catalogTypes.ts'
import { loadPlatformProducts, loadRecommendationCatalog, loadUpgradeProducts, toPricedProduct } from '../src/features/planner/recommendationProducts.ts'

const time = '2026-11-02T00:00:00Z'
function detail(id = 'gpu', amount = 200_000): CatalogDetail {
  return { product: { id, type: 'GPU', manufacturer: 'NVIDIA', modelName: 'GeForce RTX 3060 12GB',
    partNumber: null, verificationStatus: 'PARTIAL', active: true, createdAt: time, updatedAt: time,
    currentPrice: { amountKrw: amount, sourceName: 'TEST', sourceUrl: 'https://example.com', observedAt: time },
    priceStatus: { origin: 'SHARED', lookupStatus: 'OK', freshness: 'FRESH', catalogVersion: 'test',
      checkedAt: time, lastSuccessAt: time, includedInTotal: true },
    referencePrice: { amountKrw: null, status: 'UNCONFIRMED', updatedAt: time } },
    specification: { vramBytes: 12 * 1024 ** 3 }, sources: [], attributions: [] }
}

test('묶음·상세 응답은 같은 제품 식별 정보를 전달하고 목록과 충돌하면 연결만 생략한다', async () => {
  const value = detail()
  const catalogIdentity = { manufacturer: 'Sapphire', modelName: 'PULSE Radeon RX 9070 XT 16GB',
    partNumber: '11348-03-20G', canonicalId: '4c2d0c51-c1cc-37ce-bdcf-2aa8675b2f02' }
  Object.assign(value.product, catalogIdentity)
  const getProduct = async (batch: boolean, listed = value.product) => {
    const result = await loadUpgradeProducts({
      async search() {
        return { items: [listed], page: 0, size: 100, totalPages: 1, totalElements: 1, attributions: [],
          ...(batch && { specifications: { gpu: value.specification } }) }
      },
      async get() { assert.equal(batch, false); return value },
    }, new AbortController().signal, ['GPU'])
    return result.GPU?.[0]
  }
  const product = await getProduct(true)
  assert.deepEqual(product?.catalogIdentity, catalogIdentity)
  assert.deepEqual(await getProduct(false), product)
  for (const change of [{ canonicalId: 'other' }, { partNumber: null }, { modelName: 'PULSE Radeon RX 9070 16GB' }]) {
    const result = await getProduct(false, { ...value.product, ...change })
    assert.deepEqual({ ...result, catalogIdentity }, product)
    assert.equal(result?.catalogIdentity, undefined)
  }
})

test('같은 제품은 유효한 최근 관측을 한 번만 쓰고 가격 근거는 원자료에만 보존한다', () => {
  const value = detail()
  value.product.priceStatus!.freshness = 'STALE'
  value.product.referenceEstimate = { amountKrw: 100_000, basis: 'LAUNCH_PRICE', sourceDate: '2025-01-12' } as ReferenceEstimate
  const original = structuredClone(value)
  assert.deepEqual(toPricedProduct(value), {
    id: 'gpu', name: 'NVIDIA GeForce RTX 3060 12GB', priceKrw: 200_000,
    specification: value.specification, attributions: [],
  })
  assert.deepEqual(value, original)
})

test('단가가 같으면 관측·과거·모델·출시·유사 제품 가격에서 동일한 추천 입력을 만든다', () => {
  for (const basis of ['HISTORICAL_RETAIL', 'MODEL_RETAIL_REFERENCE', 'LAUNCH_PRICE', 'SIMILAR_PART_ESTIMATE'] as const) {
    const value = detail()
    value.product.currentPrice = null
    value.product.referenceEstimate = { amountKrw: 200_000, basis, reviewedAt: time } as ReferenceEstimate
    assert.deepEqual(toPricedProduct(value), toPricedProduct(detail()))
  }
})

test('게임 상대 점수에 없는 Blender 렌더링 GPU도 목록에서 미리 제거하지 않는다', async () => {
  const entry = detail('render-only')
  entry.product.modelName = 'GeForce GTX 1660'
  const { products, counts } = await loadRecommendationCatalog({
    async search() {
      return { items: [entry.product], specifications: { 'render-only': { vramBytes: 6 * 1024 ** 3 } },
        page: 0, size: 100, totalElements: 1, totalPages: 1, attributions: [] }
    },
    async get() { assert.fail('묶음 응답에는 상세 조회가 필요하지 않음') },
  }, new AbortController().signal, ['GPU'])
  assert.deepEqual(products.GPU?.map(product => product.id), ['render-only'])
  assert.equal(counts.GPU?.noScore, 0)
})

test('마지막 성공 관측은 만료나 일시적인 조회 장애에도 비교 가격으로 유지한다', () => {
  const value = detail()
  Object.assign(value.product.priceStatus!, { freshness: 'EXPIRED', includedInTotal: false })
  assert.deepEqual(toPricedProduct(value), toPricedProduct(detail()))
  value.product.priceStatus!.lookupStatus = 'UNAVAILABLE'
  assert.deepEqual(toPricedProduct(value), toPricedProduct(detail()))
})

for (const [name, status] of [
  ['성공 이력 없는 장애', { lookupStatus: 'UNAVAILABLE', lastSuccessAt: null, includedInTotal: false }],
  ['공유 조회와 혼용된 로컬', { origin: 'LOCAL' }],
  ['합계에서 제외한 경고', { freshness: 'STALE', includedInTotal: false }],
  ['합계에 포함한 만료', { freshness: 'EXPIRED', includedInTotal: true }],
  ['조회 이력이 없는 만료', { freshness: 'EXPIRED', includedInTotal: false, lastSuccessAt: null }],
  ['알 수 없는 제품', { lookupStatus: 'UNKNOWN_PRODUCT', includedInTotal: false }],
] as [string, Partial<CatalogPriceStatus>][]) {
  test(`${name} 상태와 모순되는 금액은 추천에 쓰지 않는다`, () => {
    const value = detail()
    Object.assign(value.product.priceStatus!, status)
    assert.equal(toPricedProduct(value), null)
  })
}

test('RAM 단가는 판매 단위가 제원과 일치할 때만 채택한다', () => {
  assert.equal(toPricedProduct(detail())?.priceKrw, 200_000)
  const value = detail()
  value.product.type = 'RAM'
  value.product.currentPrice = null
  value.product.referenceEstimate = { amountKrw: 100_000, moduleCount: 2 } as ReferenceEstimate
  value.specification = { moduleCount: 2, moduleCapacityBytes: 16 * 1024 ** 3, memoryType: 'DDR4' }
  assert.equal(toPricedProduct(value)?.priceKrw, 100_000)
  value.product.referenceEstimate.moduleCount = 1
  assert.equal(toPricedProduct(value), null)
})

test('같은 이름의 다른 상품 ID·가격도 잃지 않고 상세 제원을 가져온다', async () => {
  const records = [detail('expensive', 400_000), detail('cheap', 200_000)]
  const detailCalls: string[] = []
  const result = await loadUpgradeProducts({
    async search(type, _query, options) {
      assert.equal(options?.includeSpecifications, true)
      return { items: type === 'GPU' ? records.map((item) => item.product) : [],
        page: 0, size: 100, totalElements: 2, totalPages: 1, attributions: [] }
    },
    async get(id) { detailCalls.push(id); return records.find((item) => item.product.id === id)! },
  }, new AbortController().signal)
  assert.deepEqual(detailCalls, ['expensive', 'cheap'])
  assert.deepEqual(result.GPU?.map((item) => item.id), ['expensive', 'cheap'])
  assert.equal(result.GPU?.[1].specification?.vramBytes, 12 * 1024 ** 3)
})

test('선택한 종류의 묶음 제원은 상세 조회 없이 목록 가격·출처로 추천한다', async () => {
  const current = detail('current', 400_000)
  const past = detail('past', 200_000)
  const local = detail('local', 100_000)
  Object.assign(past.product.priceStatus!, { freshness: 'EXPIRED', includedInTotal: false })
  Object.assign(local.product.priceStatus!, { origin: 'LOCAL', lookupStatus: 'NOT_IN_SCOPE', freshness: null,
    catalogVersion: null, checkedAt: null, lastSuccessAt: null })
  const attributions = [{ name: 'Example', notice: 'Example source', url: 'https://example.com',
    license: 'Example license', licenseUrl: 'https://example.com/license' }]
  const requested: string[] = []
  const result = await loadUpgradeProducts({
    async search(type, query, options) {
      assert.equal(query, '')
      assert.equal(options?.includeSpecifications, true)
      const page = options?.page ?? 0
      requested.push(`${type}:${page}`)
      const records = page === 0 ? [current, local] : [past]
      return { items: records.map(({ product }) => product),
        specifications: Object.fromEntries(records.map(({ product, specification }) => [product.id, specification])),
        page, size: 100, totalElements: 3, totalPages: 2, attributions }
    },
    async get() { assert.fail('batched products must not request details') },
  }, new AbortController().signal, ['GPU'])
  assert.deepEqual(requested, ['GPU:0', 'GPU:1'])
  assert.deepEqual(result.GPU, [current, local, past].map((entry) => toPricedProduct({ ...entry, attributions })))
  assert.deepEqual(result.CPU, [])
  assert.deepEqual(result.RAM, [])
})

test('요청한 종류의 고유 ID별로만 가격과 점수 누락을 집계하고 나중에 확인된 후보를 보존한다', async () => {
  const unknown = detail('unknown')
  unknown.product.modelName = 'Unscored GPU'
  const noPrice = detail('no-price')
  noPrice.product.currentPrice = null
  const local = detail('local')
  local.product.priceStatus!.origin = 'LOCAL'
  const other = detail('other')
  other.product.type = 'CPU'
  const recovered = detail('recovered')
  const missing = detail('recovered')
  missing.product.currentPrice = null
  const pages = [[missing, unknown, noPrice, other], [unknown, noPrice, local, recovered, detail('zero', 0)]]
  const { products, counts } = await loadRecommendationCatalog({
    async search(type, _query, options) {
      const page = options?.page ?? 0
      const records = type === 'GPU' ? pages[page] : []
      return { items: records.map(({ product }) => product),
        specifications: Object.fromEntries(records.map(({ product, specification }) => [product.id, specification])),
        page, size: 100, totalElements: type === 'GPU' ? 9 : 0, totalPages: type === 'GPU' ? 2 : 0, attributions: [] }
    },
    async get() { assert.fail('묶음 응답에는 상세 조회가 필요하지 않음') },
  }, new AbortController().signal, ['GPU', 'CPU'])
  assert.deepEqual(products.GPU?.map(({ id }) => id), ['recovered'])
  assert.deepEqual(counts, {
    GPU: { total: 5, noPrice: 3, noScore: 1, invalidKit: 0 },
    CPU: { total: 0, noPrice: 0, noScore: 0, invalidKit: 0 },
  })
})

test('상세 조회의 가격과 RAM 판매 단위를 검증하고 상품마다 하나의 제외 사유만 집계한다', async () => {
  const records = ['valid', 'mismatch', 'incomplete', 'missing-price'].map((id) => {
    const entry = detail(id)
    entry.product.type = 'RAM'
    entry.specification = { moduleCount: 2, moduleCapacityBytes: 16 * 1024 ** 3 }
    return entry
  })
  const { products, counts } = await loadRecommendationCatalog({
    async search() {
      return { items: records.map(({ product }) => product),
        page: 0, size: 100, totalElements: records.length, totalPages: 1, attributions: [] }
    },
    async get(id) {
      const entry = structuredClone(records.find(({ product }) => product.id === id)!)
      if (id === 'mismatch') {
        entry.product.currentPrice = null
        entry.product.referenceEstimate = { amountKrw: 100_000, moduleCount: 1 } as ReferenceEstimate
      }
      if (id === 'incomplete' || id === 'missing-price') entry.specification.moduleCount = null
      if (id === 'missing-price') entry.product.currentPrice = null
      return entry
    },
  }, new AbortController().signal, ['RAM'])
  assert.deepEqual(products.RAM?.map(({ id }) => id), ['valid'])
  assert.deepEqual(counts.RAM, { total: 4, noPrice: 1, noScore: 0, invalidKit: 2 })
})

test('묶음 제원 일부가 누락되면 상세 조회로 숨기지 않는다', async () => {
  await assert.rejects(loadUpgradeProducts({
    async search() { return { items: [detail().product], specifications: {},
      page: 0, size: 100, totalElements: 1, totalPages: 1, attributions: [] } },
    async get() { assert.fail('partial batched specifications must not fall back') },
  }, new AbortController().signal, ['GPU']), /추천 상품과 일치하는 제원 자료가 없습니다/)
})

test('취소 이후 도착한 묶음 목록은 추천 자료로 확정하지 않는다', async () => {
  const controller = new AbortController()
  const entry = detail()
  const request = loadUpgradeProducts({
    async search() {
      controller.abort()
      return { items: [entry.product], specifications: { [entry.product.id]: entry.specification },
        page: 0, size: 100, totalElements: 1, totalPages: 1, attributions: [] }
    },
    async get() { assert.fail('cancelled request must not fetch details') },
  }, controller.signal, ['GPU'])
  await assert.rejects(request, { name: 'AbortError' })
})

test('카탈로그 기본값인 비활성(미검증) 상품도 가격이 있으면 추천 후보로 쓴다', () => {
  const value = detail()
  value.product.active = false
  value.product.verificationStatus = 'UNVERIFIED'
  assert.equal(toPricedProduct(value)?.priceKrw, 200_000)
})

function boardDetail(id: string): CatalogDetail {
  const value = detail(id)
  Object.assign(value.product, { type: 'MOTHERBOARD', manufacturer: 'ASUS', modelName: 'PRIME H610M-K D4' })
  value.specification = { socketCode: 'LGA1700', memoryType: 'DDR4', memorySlotCount: 2 }
  return value
}

test('플랫폼은 조회한 CPU·GPU를 재사용하고 RAM·보드만 추가하며 장착 확인 전용은 단품 검토 통계에만 남긴다', async () => {
  const cpu = detail('cpu')
  Object.assign(cpu.product, { type: 'CPU', manufacturer: 'Intel', modelName: 'Core i5-14600KF' })
  cpu.specification = { socketCode: 'LGA1700', coreCount: 14 }
  const model = structuredClone(cpu)
  model.product.id = 'cpu-model'
  model.product.identityKind = 'MODEL_REFERENCE'
  const ram = detail('ram')
  ram.product.type = 'RAM'
  ram.specification = { moduleCount: 2, moduleCapacityBytes: 16 * 1024 ** 3, memoryType: 'DDR4' }
  const board = boardDetail('board')
  board.product.active = false
  board.product.role = 'UNASSIGNED'
  board.product.priceStatus!.freshness = 'STALE'
  const installed = boardDetail('installed')
  installed.product.role = 'INSTALLED_PC_REFERENCE'
  const local = boardDetail('local')
  local.product.priceStatus!.origin = 'LOCAL'
  const records = [cpu, model, detail(), ram, board, installed, local]
  const requests: string[] = []
  const controller = new AbortController()
  const client = {
    async search(type: string, _query: string, options?: { includeSpecifications?: boolean; signal?: AbortSignal }) {
      assert.equal(options?.signal, controller.signal)
      assert.equal(options?.includeSpecifications, true)
      requests.push(type)
      const items = records.filter(({ product }) => product.type === type)
      return { items: items.map(({ product }) => product),
        specifications: Object.fromEntries(items.map(({ product, specification }) => [product.id, specification])),
        page: 0, size: 100, totalElements: items.length, totalPages: 1, attributions: [] }
    },
    async get() { assert.fail('묶음 제원으로 충분함') },
  }
  const kinds = ['CPU', 'GPU'] as const
  const first = await loadRecommendationCatalog(client, controller.signal, kinds)
  const next = await loadPlatformProducts(client, controller.signal, first.products, kinds)
  assert.deepEqual(requests, ['CPU', 'GPU', 'RAM', 'MOTHERBOARD'])
  assert.deepEqual(Object.keys(first.products), ['CPU', 'GPU', 'RAM'])
  assert.deepEqual(first.products.CPU?.map(item => item.id), ['cpu', 'cpu-model'])
  assert.equal(first.products.CPU?.[1].referenceOnly, true)
  assert.deepEqual(first.products.RAM, [])
  assert.deepEqual(next.products.CPU, [toPricedProduct(cpu)])
  assert.deepEqual(next.products.GPU, first.products.GPU)
  assert.deepEqual(next.products.RAM, [toPricedProduct(ram)])
  assert.deepEqual(next.boards, [toPricedProduct(board)])
  assert.equal(next.boards[0].priceKrw, 200_000)
})

test('플랫폼은 빈 RAM 목록을 재요청하지 않고 누락된 CPU와 보드만 상세 조회한다', async () => {
  const cpu = detail('cpu')
  Object.assign(cpu.product, { type: 'CPU', manufacturer: 'AMD', modelName: 'Ryzen 5 5600' })
  cpu.specification = { socketCode: 'AM4' }
  const board = boardDetail('board')
  Object.assign(board.product.priceStatus!, { freshness: 'EXPIRED', includedInTotal: false })
  const installed = boardDetail('model')
  const calls: string[] = []
  const result = await loadPlatformProducts({
    async search(type) {
      assert.ok(type === 'CPU' || type === 'MOTHERBOARD')
      const items = type === 'CPU' ? [cpu.product] : [board.product, { ...installed.product, identityKind: 'MODEL_REFERENCE' as const }]
      return { items, page: 0, size: 100, totalElements: items.length, totalPages: 1, attributions: [] }
    },
    async get(id) {
      calls.push(id)
      return [cpu, board, installed].find(({ product }) => product.id === id)!
    },
  }, new AbortController().signal, { RAM: [] }, ['RAM'])
  assert.deepEqual(calls, ['cpu', 'board', 'model'])
  assert.deepEqual(result.products, { CPU: [toPricedProduct(cpu)], GPU: [], RAM: [] })
  assert.deepEqual(result.boards, [toPricedProduct(board)])
  assert.equal(result.boards[0].priceKrw, 200_000)
})

test('보드 상세 응답의 상품 ID·종류 불일치 및 취소를 그대로 전달한다', async () => {
  const board = boardDetail('board')
  for (const mode of ['id', 'kind', 'cancel']) {
    const controller = new AbortController()
    const request = loadPlatformProducts({
      async search(type) {
        assert.equal(type, 'MOTHERBOARD')
        return { items: [board.product], page: 0, size: 100, totalElements: 1, totalPages: 1, attributions: [] }
      },
      async get() {
        if (mode === 'cancel') controller.abort()
        return mode === 'kind' ? detail('board') : boardDetail('other')
      },
    }, controller.signal, {}, ['CPU', 'RAM'])
    if (mode === 'cancel') await assert.rejects(request, { name: 'AbortError' })
    else await assert.rejects(request, /ID·종류가 일치하지 않습니다/)
  }
})
