import assert from 'node:assert/strict'
import test from 'node:test'
import type { PricedProduct } from '../src/features/planner/upgradeRecommendation.ts'
import { priceBasis, priceBreakdown, priceEvidence } from '../src/features/planner/planPricing.ts'

function product(priceKind: PricedProduct['priceKind'], priceKrw: number): PricedProduct {
  return { priceKind, priceKrw, id: priceKind, name: priceKind, priceSource: null, priceUrl: null }
}

test('혼합 합계에서 경과·만료·추정 가격을 구분하고 한 키트는 한 번만 반영한다', () => {
  const items = [product('ESTIMATE', 100), product('STALE', 300), product('PAST', 200), product('CURRENT', 10),
    { ...product('PAST', 150), id: 'ram', specification: { moduleCount: 2 } }]
  assert.deepEqual(priceBreakdown(items), [
    { kind: 'CURRENT', count: 1, amount: 10 }, { kind: 'STALE', count: 1, amount: 300 },
    { kind: 'PAST', count: 2, amount: 350 }, { kind: 'ESTIMATE', count: 1, amount: 100 },
  ])
  assert.equal(priceBasis(items.map(item => item.priceKind)), '48시간 경과 판매가·지난 판매가·참고 추정가 포함')
  assert.equal(priceBasis([]), '교체 없음')
  assert.equal(priceBasis(['CURRENT']), '현재가 기준')
})

test('관측일은 한국 날짜로 표시하고 서버에서 결정한 신선도는 바꾸지 않는다', () => {
  const value = { ...product('STALE', 100), observedAt: '2026-12-31T15:00:00Z' }
  assert.equal(priceEvidence(value), '2027-01-01 관측')
  assert.equal(value.priceKind, 'STALE')
  assert.equal(priceEvidence({ ...value, observedAt: 'wrong' }), '관측일 미상')
  assert.equal(priceEvidence(product('PAST', 200)), '관측일 미상')
})

test('참고 추정가에는 판매처 관측일을 섞지 않고 제공된 근거와 날짜만 표시한다', () => {
  const data = { ...product('ESTIMATE', 100), observedAt: '2026-12-01T00:00:00Z' }
  assert.equal(priceEvidence({ ...data, estimateBasis: 'LAUNCH_PRICE', estimateDate: '2021-01-02' }), '출시가 · 2021-01-02')
  assert.equal(priceEvidence({ ...data, estimateBasis: 'HISTORICAL_RETAIL' }), '과거 판매가')
  assert.equal(priceEvidence({ ...data, estimateBasis: 'MODEL_RETAIL_REFERENCE' }), '동일 모델 판매가')
  assert.equal(priceEvidence({ ...data, estimateBasis: 'SIMILAR_PART_ESTIMATE' }), '유사 제품 가격')
  assert.equal(priceEvidence(data), '')
})
