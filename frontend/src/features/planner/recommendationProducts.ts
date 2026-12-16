import type { CatalogClient } from '../catalog/catalogClient.ts'
import { catalogIdentity, referenceOnly } from '../catalog/productIdentity.ts'
import { projectPrice } from '../catalog/projectPrice.ts'
import type { CatalogAttribution, CatalogDetail, CatalogProduct, CatalogSpecification } from '../catalog/catalogTypes.ts'
import { productScore, ramModules, UPGRADE_PART_KINDS, type PricedProduct, type UpgradePartKind } from './upgradeRecommendation.ts'
import { gpuRenderScore } from './workloadRanking.ts'

export type UpgradeProducts = Partial<Record<UpgradePartKind, PricedProduct[]>>
export type CatalogCounts = { total: number; noPrice: number; noScore: number; invalidKit: number }
type ProductDetail = Pick<CatalogDetail, 'product' | 'specification' | 'attributions'>
type CatalogKind = UpgradePartKind | 'MOTHERBOARD'

function classifyProduct(detail: ProductDetail, listed = detail.product): PricedProduct | 'noPrice' | 'invalidKit' {
  const { product, specification } = detail
  const price = projectPrice(product)
  if (!price) return 'noPrice'
  if (product.type === 'RAM') {
    const modules = ramModules(specification)
    if (!modules || price.moduleCount !== undefined && price.moduleCount !== modules.quantity) return 'invalidKit'
  }
  const identity = product.type === 'MOTHERBOARD' ? undefined : catalogIdentity(product, listed)
  return { id: product.id, name: `${product.manufacturer} ${product.modelName}`, priceKrw: price.amountKrw,
    ...(identity && { catalogIdentity: identity }),
    ...(referenceOnly(product) || referenceOnly(listed) ? { referenceOnly: true } : {}),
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
        const price = projectPrice(product)
        if (price && hasScore(kind, product)) {
          skipped.delete(product.id)
          found.set(product.id, { product, specification, attributions: result.attributions })
        } else if (!found.has(product.id)) {
          skipped.set(product.id, price ? 'noScore' : 'noPrice')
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
