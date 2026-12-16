import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { priceTotal } from '../src/features/builder/buildSlots.ts'
import { formatProjectPrice } from '../src/features/catalog/catalogPresentation.ts'
import type { CatalogDetail, CatalogProduct, CurrentPrice, ReferenceEstimate } from '../src/features/catalog/catalogTypes.ts'
import { projectPrice } from '../src/features/catalog/projectPrice.ts'
import { createManualDraft, linkCatalog } from '../src/features/pc/partDraft.ts'
import { won } from '../src/features/planner/planPricing.ts'
import { toPricedProduct } from '../src/features/planner/recommendationProducts.ts'

const time = '2026-11-02T00:00:00Z'
function card(amountKrw: number): CatalogDetail {
  return {
    product: { id: 'gpu', type: 'GPU', manufacturer: 'ASRock', modelName: 'Intel Arc B580 Challenger 12GB OC',
      partNumber: null, verificationStatus: 'PARTIAL', active: false, createdAt: time, updatedAt: time,
      currentPrice: { amountKrw, sourceName: 'TEST', sourceUrl: 'https://example.com', observedAt: time },
      referencePrice: { amountKrw: 1, status: 'CONFIRMED', updatedAt: time } },
    specification: { vramBytes: 12 * 1024 ** 3 }, sources: [], attributions: [],
  }
}

function line(detail: CatalogDetail, quantity = 1) {
  const draft = linkCatalog(createManualDraft(detail.product.type), detail.product)
  return { detail, draft: { ...draft, quantity } }
}

function fixture<T>(path: string): T {
  return JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'))
}

type Identity = Pick<CatalogProduct, 'type' | 'manufacturer' | 'modelName' | 'partNumber'> & { canonicalId: string }
function productFor({ canonicalId, type, manufacturer, modelName, partNumber }: Identity): CatalogProduct {
  return { ...card(1).product, id: 'local-' + canonicalId, canonicalId, type, manufacturer, modelName, partNumber,
    currentPrice: null, referenceEstimate: null }
}

test('확장 자료 13종의 식별자와 제원이 비교 가격에 연결되고 새 가격은 보존된다', () => {
  const { products } = fixture<{ products: (Identity & Pick<CatalogDetail, 'specification'>)[] }>(
    'backend/src/main/resources/catalog/desktop-expansion-v1.json')
  const expected = new Map([
    ['NH-U12S', 109_000], ['AK400 ZERO DARK', 39_000], ['NH-L9a-AM5', 79_000],
    ['870 EVO 500GB', 139_000], ['970 EVO Plus 1TB', 239_000], ['990 PRO 2TB', 699_000],
    ['9100 PRO 1TB', 469_000], ['EXCERIA PLUS G3 1TB', 219_000],
    ['MAG A550BN', 62_000], ['MAG A750BN PCIE5', 82_000], ['RM850x ATX 3.1', 181_000],
    ['Pop Mini Air RGB Black TG Clear Tint', 125_000], ['Pop 2 Air Black TG', 159_000],
  ])
  assert.equal(products.length, 13)
  assert.equal(new Set(products.map(item => item.canonicalId)).size, expected.size)
  const lines = products.map(item => {
    const product = productFor(item)
    const amountKrw = expected.get(product.modelName)
    assert.ok(amountKrw, product.modelName)
    const empty: CatalogProduct['priceStatus'] = {
      origin: 'LOCAL', lookupStatus: 'NOT_IN_SCOPE', freshness: null, catalogVersion: null,
      checkedAt: null, lastSuccessAt: null, includedInTotal: false,
    }
    assert.deepEqual(projectPrice({ ...product, priceStatus: empty }), { amountKrw, source: 'PROJECT' }, product.modelName)
    assert.equal(projectPrice({ ...product, priceStatus: { ...empty, includedInTotal: true } }), null)
    assert.equal(formatProjectPrice(product), amountKrw.toLocaleString('ko-KR') + '원')
    assert.deepEqual(projectPrice({ ...product, currentPrice: card(51_200).product.currentPrice }),
      { source: 'OBSERVED', amountKrw: 51_200 })
    assert.deepEqual(projectPrice({ ...product, referenceEstimate: { amountKrw: 73_000 } as ReferenceEstimate }),
      { source: 'REFERENCE', amountKrw: 73_000 })
    return line({ product, specification: item.specification, sources: [], attributions: [] })
  })
  assert.deepEqual(priceTotal(lines), { amountKrw: [...expected.values()].reduce((sum, value) => sum + value, 0),
    pricedItems: 13, unpriced: 0, quantityNeedsCheck: 0 })
})

test('파워·케이스 7종 중 가격이 비어 있던 5종만 채우고 비슷한 제품이나 미확인 ID에 전용하지 않는다', () => {
  const { products } = fixture<{ products: (Identity & Pick<CatalogProduct, 'currentPrice'>)[] }>(
    'data/catalog-review/power-case-pilot-2026-10-11.json')
  const missing = new Map([
    ['MAG A750GL PCIE5 II', 139_000], ['MAG A850GL PCIE5 II', 159_000], ['SF1000 Platinum (2024)', 319_000],
    ['Prime AP201 Mesh Black', 99_000], ['MasterBox NR200 Black', 109_000],
  ])
  assert.equal(products.length, 7)
  for (const item of products) {
    const product = productFor(item)
    if (item.currentPrice) {
      assert.deepEqual(projectPrice({ ...product, currentPrice: item.currentPrice }),
        { source: 'OBSERVED', amountKrw: item.currentPrice.amountKrw })
      assert.equal(projectPrice(product), null)
      continue
    }
    product.priceStatus = { origin: 'SHARED', lookupStatus: 'NO_PRICE', freshness: 'NO_PRICE',
      catalogVersion: 'test', checkedAt: time, lastSuccessAt: time, includedInTotal: false }
    assert.deepEqual(projectPrice(product), { source: 'PROJECT', amountKrw: missing.get(item.modelName) })
    missing.delete(item.modelName)
    for (const mismatch of [{ canonicalId: null }, { canonicalId: product.id }, { type: 'GPU' as const },
      { manufacturer: '다른 제조사' }, { modelName: item.modelName + ' V2' }, { partNumber: 'other-sku' }]) {
      assert.equal(projectPrice({ ...product, ...mismatch }), null)
    }
  }
  assert.equal(missing.size, 0)
})

test('기존 307종 중 7종의 지정된 가격·시각만 보정하고 원자료와 후속 가격을 유지한다', () => {
  // 현재 운영 파일이 갱신되어도 당시 보정 범위는 같은 스냅샷으로 대조한다.
  type Source = { sourceName: string; externalId: string }
  const { products } = fixture<{ products: { identity: Identity; sourceIdentity: Source }[] }>(
    'data/catalog-shared/all-catalog-identities-2026-10-10.json')
  const { items } = fixture<{ items: { product: Source; price: Pick<CurrentPrice, 'amountKrw' | 'observedAt'> }[] }>(
    'data/catalog-review/remaining232-price-proposal-2026-10-10.json')
  const references = fixture<{ products: { identity: Identity; referenceEstimate: ReferenceEstimate }[] }>(
    'data/catalog-shared/approved-power-case-reference-prices-2026-10-11.json')
  const corrections = new Map([
    ['Ryzen 9 7950X', 795_000], ['Core i7-12700KF', 419_000], ['Core i7-13700KF', 529_000],
    ['GeForce GTX 1080 Ti GAMING X 11G', 440_000], ['GeForce GTX 1080 GAMING X 8G', 420_000],
    ['Intel Arc A770 Phantom Gaming 16GB OC', 795_000], ['PULSE Radeon RX 5700 XT 8GB', 425_000],
  ])
  assert.equal(products.length, 307)
  for (const { identity, sourceIdentity } of products) {
    const observation = items.find(({ product }) => product.sourceName === sourceIdentity.sourceName &&
      product.externalId === sourceIdentity.externalId)?.price
    const referenceEstimate = references.products.find(p => p.identity.canonicalId === identity.canonicalId)?.referenceEstimate
    const currentPrice = observation ? { ...observation, sourceName: 'TEST', sourceUrl: 'https://example.com' } : null
    const product = { ...productFor(identity), currentPrice, referenceEstimate }
    const original = currentPrice ?? referenceEstimate
    assert.ok(original, identity.modelName)
    const amountKrw = corrections.get(identity.modelName)
    if (!amountKrw) {
      assert.equal(projectPrice(product)?.amountKrw, original.amountKrw, identity.modelName)
      assert.notEqual(projectPrice(product)?.source, 'PROJECT')
      continue
    }
    corrections.delete(identity.modelName)
    const before = structuredClone(product)
    const priceStatus: CatalogProduct['priceStatus'] = {
      origin: 'SHARED', lookupStatus: currentPrice ? 'OK' : 'NO_PRICE', freshness: currentPrice ? 'EXPIRED' : 'NO_PRICE',
      catalogVersion: 'test', checkedAt: time, lastSuccessAt: time, includedInTotal: false,
    }
    assert.deepEqual(projectPrice({ ...product, priceStatus }), { source: 'PROJECT', amountKrw })
    assert.notEqual(projectPrice({ ...product, priceStatus: { ...priceStatus, includedInTotal: true } })?.source, 'PROJECT')
    assert.equal(toPricedProduct({ product, specification: {}, attributions: [] })?.priceKrw, amountKrw)
    assert.deepEqual(product, before)
    assert.equal(projectPrice(productFor(identity)), null)
    assert.equal(projectPrice({ ...product, partNumber: 'other-sku' })?.amountKrw, original.amountKrw)
    if (currentPrice) {
      for (const changed of [{ ...currentPrice, observedAt: time }, { ...currentPrice, amountKrw: original.amountKrw + 1 }]) {
        assert.deepEqual(projectPrice({ ...product, currentPrice: changed }), { source: 'OBSERVED', amountKrw: changed.amountKrw })
      }
    } else {
      assert.ok(referenceEstimate)
      for (const changed of [{ ...referenceEstimate, reviewedAt: time }, { ...referenceEstimate, amountKrw: original.amountKrw + 1 }]) {
        assert.deepEqual(projectPrice({ ...product, referenceEstimate: changed }), { source: 'REFERENCE', amountKrw: changed.amountKrw })
      }
      assert.deepEqual(projectPrice({ ...product, currentPrice: card(51_200).product.currentPrice }),
        { source: 'OBSERVED', amountKrw: 51_200 })
    }
  }
  assert.equal(corrections.size, 0)
})

test('가격 상태와 관계없이 검색·구성·추천에서 같은 금액을 사용하며 원자료는 수정하지 않는다', () => {
  for (const status of ['LEGACY', 'LOCAL', 'FRESH', 'STALE', 'EXPIRED', 'UNAVAILABLE', 'REFERENCE'] as const) {
    const detail = card(454_000)
    const { product } = detail
    if (status === 'LOCAL') product.priceStatus = {
      origin: 'LOCAL', lookupStatus: 'NOT_IN_SCOPE', freshness: null, catalogVersion: null,
      lastSuccessAt: null, checkedAt: null, includedInTotal: true,
    }
    else if (status === 'REFERENCE') product.currentPrice = null
    else if (status !== 'LEGACY') product.priceStatus = {
      origin: 'SHARED', lookupStatus: status === 'UNAVAILABLE' ? status : 'OK',
      freshness: status === 'UNAVAILABLE' ? 'STALE' : status,
      catalogVersion: 'test', lastSuccessAt: time, checkedAt: time,
      includedInTotal: status === 'FRESH' || status === 'STALE',
    }
    product.referenceEstimate = { amountKrw: status === 'REFERENCE' ? 454_000 : 500_000 } as ReferenceEstimate
    const before = structuredClone(detail)
    assert.equal(formatProjectPrice(product), '454,000원', status)
    assert.equal(priceTotal([line(detail)]).amountKrw, 454_000, status)
    assert.equal(toPricedProduct(detail)?.priceKrw, 454_000, status)
    assert.equal(projectPrice(product)?.source, status === 'REFERENCE' ? 'REFERENCE' : 'OBSERVED')
    assert.deepEqual(detail, before)
  }
})

test('유효하지 않은 금액은 다음 가격을 확인하고 둘 다 없으면 합계와 추천에서 제외한다', () => {
  for (const invalid of [0, -1, 0.5, NaN, Infinity, 1_000_000_000_000]) {
    const detail = card(invalid)
    detail.product.referenceEstimate = { amountKrw: invalid } as ReferenceEstimate
    assert.equal(formatProjectPrice(detail.product), '가격 미확인')
    assert.deepEqual(priceTotal([line(detail)]), { amountKrw: 0, pricedItems: 0, unpriced: 1, quantityNeedsCheck: 0 })
    assert.equal(toPricedProduct(detail), null)
    detail.product.referenceEstimate.amountKrw = 454_000
    assert.equal(toPricedProduct(detail)?.priceKrw, 454_000)
    assert.equal(priceTotal([line(detail)]).amountKrw, 454_000)
  }
})

test('GPU와 RAM 두 장으로 구성한 한 키트는 어느 화면에서도 81만원이다', () => {
  const gpu = card(454_000)
  const ram: CatalogDetail = { ...gpu,
    product: { ...gpu.product, type: 'RAM', id: 'kit', manufacturer: 'Kingston', modelName: 'FURY Beast DDR4 32GB',
      currentPrice: null, referenceEstimate: { amountKrw: 356_000, moduleCount: 2 } as ReferenceEstimate },
    specification: { moduleCount: 2, moduleCapacityBytes: 16 * 1024 ** 3, memoryType: 'DDR4' },
  }
  const { amountKrw } = priceTotal([line(gpu), line(ram, 2)])
  assert.equal(amountKrw, 810_000)
  assert.equal(won(amountKrw), '₩810,000')
  assert.equal(toPricedProduct(gpu)!.priceKrw + toPricedProduct(ram)!.priceKrw, amountKrw)
  ram.specification.moduleCount = 1
  assert.equal(toPricedProduct(ram), null)
  assert.deepEqual(priceTotal([line(gpu), line(ram, 2)]),
    { amountKrw: 454_000, pricedItems: 1, unpriced: 0, quantityNeedsCheck: 1 })
})
