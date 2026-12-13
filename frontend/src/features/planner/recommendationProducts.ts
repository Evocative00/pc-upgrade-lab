import type { CatalogClient } from '../catalog/catalogClient.ts'
import { hasObservedReferencePrice, isCurrentPriceIncluded } from '../catalog/catalogPresentation.ts'
import type { CatalogAttribution, CatalogDetail, CatalogProduct, CatalogSpecification } from '../catalog/catalogTypes.ts'
import { productScore, ramModules, UPGRADE_PART_KINDS, type PricedProduct, type UpgradePartKind } from './upgradeRecommendation.ts'
import { gpuRenderScore } from './workloadRanking.ts'

export type UpgradeProducts = Partial<Record<UpgradePartKind, PricedProduct[]>>
export type CatalogCounts = { total: number; noPrice: number; noScore: number; invalidKit: number }
type ProductDetail = Pick<CatalogDetail, 'product' | 'specification' | 'attributions'>
type CatalogKind = UpgradePartKind | 'MOTHERBOARD'

// 검색 응답과 상세 응답의 ID·종류·판매 단위를 함께 확인한다.
// active(is_active)는 판매 중 여부가 아니다. 카탈로그 상품은 기본이 미검증·비활성이고(중앙 가격 자료 227종 모두 false)
// 시드도 활성 상품을 거부하므로, 이 값으로 걸러내면 추천 후보가 하나도 남지 않는다. 판매 여부는 가격 자료로만 판단한다.
function observedPriceKind(product: CatalogProduct): Exclude<PricedProduct['priceKind'], 'ESTIMATE'> | null {
  const status = product.priceStatus
  if (status?.origin !== 'SHARED' || status.lookupStatus !== 'OK' || !status.checkedAt) return null
  if (status.freshness === 'EXPIRED') {
    return status.includedInTotal === false && hasObservedReferencePrice(product) ? 'PAST' : null
  }
  // 서버가 합계에 포함한 판매가 중 경고 대상만 구분한다. 브라우저 시계로 다시 판정하지 않는다.
  if (!isCurrentPriceIncluded(product)) return null
  return status.freshness === 'STALE' ? 'STALE' : 'CURRENT'
}

function recommendationPrice(product: CatalogProduct) {
  const kind = observedPriceKind(product)
  const observed = kind ? product.currentPrice : null
  const estimate = observed ? null : product.referenceEstimate
  const price = observed ?? estimate
  if (!price || !Number.isSafeInteger(price.amountKrw) || price.amountKrw <= 0) return null
  return { kind, observed, estimate, price }
}

function referenceOnly(product: CatalogProduct) {
  return product.role === 'INSTALLED_PC_REFERENCE' || product.identityKind === 'MODEL_REFERENCE'
}

function classifyProduct(detail: ProductDetail, listed = detail.product): PricedProduct | 'noPrice' | 'invalidKit' {
  const { product, specification } = detail
  const pricing = recommendationPrice(product)
  if (!pricing) return 'noPrice'
  const { kind, observed, estimate, price } = pricing
  if (product.type === 'RAM') {
    const modules = ramModules(specification)
    if (!modules || estimate && estimate.moduleCount !== modules.quantity) return 'invalidKit'
  }
  return { id: product.id, name: `${product.manufacturer} ${product.modelName}`, priceKrw: price.amountKrw,
    ...(referenceOnly(product) || referenceOnly(listed) ? { referenceOnly: true } : {}),
    priceKind: kind ?? 'ESTIMATE', priceSource: observed?.sourceName ?? null,
    priceUrl: observed?.sourceUrl ?? null, observedAt: observed?.observedAt ?? null,
    ...(estimate && { estimateBasis: estimate.basis }),
    ...(estimate?.sourceDate && { estimateDate: estimate.sourceDate }),
    specification, attributions: detail.attributions }
}

export function toPricedProduct(detail: ProductDetail): PricedProduct | null {
  const result = classifyProduct(detail)
  return typeof result === 'string' ? null : result
}

type Candidate = { product: CatalogProduct; specification?: CatalogSpecification; attributions: CatalogAttribution[] }

function hasScore(kind: CatalogKind, product: CatalogProduct): boolean {
  const name = `${product.manufacturer} ${product.modelName}`
  // 목록은 목적을 바꿔도 재사용한다. 실제 작업에 필요한 점수는 후보 비교 단계에서 검사한다.
  return kind === 'RAM' || kind === 'MOTHERBOARD' ||
    productScore(kind, name, kind === 'CPU' ? 'GAME' : 'WORK') !== null ||
    (kind === 'GPU' ? gpuRenderScore(name) !== null : productScore('CPU', product.modelName, 'WORK') !== null)
}

export async function loadUpgradeProducts(client: CatalogClient, signal: AbortSignal,
  kinds: readonly UpgradePartKind[] = UPGRADE_PART_KINDS): Promise<UpgradeProducts> {
  return (await loadRecommendationCatalog(client, signal, kinds)).products
}

export async function loadRecommendationCatalog(client: CatalogClient, signal: AbortSignal,
  kinds: readonly UpgradePartKind[] = UPGRADE_PART_KINDS): Promise<{
    products: UpgradeProducts
    counts: Partial<Record<UpgradePartKind, CatalogCounts>>
  }> {
  const selected = UPGRADE_PART_KINDS.filter((kind) => kinds.includes(kind))
  const { products: { CPU, GPU, RAM }, counts } = await loadCatalogKinds(client, signal, selected)
  signal.throwIfAborted()
  return { products: { CPU, GPU, RAM }, counts }
}

// 단품 후보와 별개로 새 CPU·보드 조합을 검토한다. 이미 조회한 빈 목록도 그대로 재사용한다.
export async function loadPlatformProducts(client: CatalogClient, signal: AbortSignal,
  loaded: UpgradeProducts, kinds: readonly UpgradePartKind[]): Promise<{ boards: PricedProduct[]; products: UpgradeProducts }> {
  const missing = (['CPU', 'RAM'] as const).filter((kind) => !kinds.includes(kind))
  const { products } = await loadCatalogKinds(client, signal, [...missing, 'MOTHERBOARD'])
  signal.throwIfAborted()
  const candidates = (items: PricedProduct[] = []) => items.filter((item) => !item.referenceOnly)
  return {
    boards: candidates(products.MOTHERBOARD),
    products: {
      CPU: candidates(kinds.includes('CPU') ? loaded.CPU : products.CPU),
      GPU: candidates(loaded.GPU),
      RAM: candidates(kinds.includes('RAM') ? loaded.RAM : products.RAM),
    },
  }
}

async function loadCatalogKinds(client: CatalogClient, signal: AbortSignal, kinds: readonly CatalogKind[]) {
  signal.throwIfAborted()
  const counts: Partial<Record<CatalogKind, CatalogCounts>> = {}
  const lists = await Promise.all(kinds.map(async (kind) => {
    const found = new Map<string, Candidate>()
    const skipped = new Map<string, 'noPrice' | 'noScore'>()
    for (let page = 0; page < 5; page++) {
      const result = await client.search(kind, '', { page, size: 100, signal, includeSpecifications: true })
      signal.throwIfAborted()
      for (const product of result.items) {
        const specification = result.specifications?.[product.id]
        if (result.specifications !== undefined &&
          (!Object.hasOwn(result.specifications, product.id) || !specification)) {
          throw new Error('추천 상품과 일치하는 제원 자료가 없습니다.')
        }
        if (product.type !== kind) continue
        // 여러 페이지에 같은 ID가 있어도 후보 또는 제외 사유 하나만 집계한다.
        if ((product.currentPrice || product.referenceEstimate) && hasScore(kind, product)) {
          skipped.delete(product.id)
          found.set(product.id, { product, specification, attributions: result.attributions })
        } else if (!found.has(product.id)) {
          skipped.set(product.id, recommendationPrice(product) ? 'noScore' : 'noPrice')
        }
      }
      if (page + 1 >= result.totalPages) break
    }
    const stats = { total: found.size + skipped.size, noPrice: 0, noScore: 0, invalidKit: 0 }
    for (const reason of skipped.values()) stats[reason]++
    counts[kind] = stats
    return { kind, products: [...found.values()] }
  }))
  signal.throwIfAborted()
  const jobs = lists.flatMap(({ kind, products }) => products.map(({ product, specification, attributions }) => ({
    kind, product, needsDetail: specification === undefined,
    priced: specification === undefined ? null : classifyProduct({ product, specification, attributions }),
  })))
  const fallback = jobs.filter((job) => job.needsDetail)
  const output: Record<CatalogKind, PricedProduct[]> = { CPU: [], GPU: [], RAM: [], MOTHERBOARD: [] }
  // 묶음 응답을 지원하지 않는 서버에서만 이전 방식으로 제원을 확인한다.
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(6, fallback.length) }, async () => {
    while (cursor < fallback.length) {
      signal.throwIfAborted()
      const job = fallback[cursor++]
      const detail = await client.get(job.product.id, signal)
      signal.throwIfAborted()
      if (detail.product.id !== job.product.id || detail.product.type !== job.kind) throw new Error('추천 상품의 ID·종류가 일치하지 않습니다.')
      job.priced = classifyProduct(detail, job.product)
    }
  }))
  signal.throwIfAborted()
  for (const { kind, priced } of jobs) {
    if (typeof priced === 'string') counts[kind]![priced]++
    else if (priced) output[kind].push(priced)
  }
  return { products: output, counts }
}
