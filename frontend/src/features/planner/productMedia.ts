import { matchesIdentity, type CatalogIdentity } from '../catalog/productIdentity.ts'
import { matchesRenderSpec, type ProductRender } from '../catalog/productRenders.ts'
import { productMediaCatalog } from './productMediaCatalog.ts'
import type { PricedProduct, UpgradePartKind } from './upgradeRecommendation.ts'

export const photoLicenses = {
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'Free Art License': 'https://artlibre.org/licence/lal/en/',
}

export type ProductPhoto = {
  file: string
  author: string
  license: keyof typeof photoLicenses
  source: string
  changes: string
  // 카드에서만 배경을 가린다. 확대 창에서는 저장한 사진을 전부 표시한다.
  silhouette?: string
}

type ManufacturerMedia = CatalogIdentity & {
  kind: 'GPU' | 'CPU'
  manufacturerUrl: string
  photo?: ProductPhoto
  render?: never
}

export type ProductMedia = ManufacturerMedia | (ProductRender & { photo?: never })

const byCanonicalId = new Map(productMediaCatalog.map(row => [row.canonicalId, row]))

// 이름 검색이나 유사 모델 대체는 참고 3D에만 허용한다. 충돌 시 링크도 함께 숨긴다.
export function productMedia(kind: UpgradePartKind, product: PricedProduct): ProductMedia | undefined {
  const identity = product.catalogIdentity
  if (!identity || product.referenceOnly) return
  const entry = byCanonicalId.get(identity.canonicalId)
  if (entry?.kind !== kind || !matchesIdentity(entry, identity) ||
    product.name !== `${entry.manufacturer} ${entry.modelName}`) return
  if (entry.render && !matchesRenderSpec(entry, product.specification)) return
  return entry
}
