import type { CatalogProduct } from './catalogTypes.ts'

export type CatalogIdentity = Pick<CatalogProduct, 'manufacturer' | 'modelName' | 'partNumber'> & { canonicalId: string }

// 장착 확인용 모델은 가격 유무와 별개다. active는 판매 가능 여부를 뜻하지 않는다.
export function referenceOnly(product: CatalogProduct) {
  return product.role === 'INSTALLED_PC_REFERENCE' || product.identityKind === 'MODEL_REFERENCE'
}

// 구버전 서버에서는 목록과 상세를 별도로 받는다. 불일치해도 가격과 추천 결과는 유지한다.
export function catalogIdentity(product: CatalogProduct, listed: CatalogProduct): CatalogIdentity | undefined {
  const { canonicalId, manufacturer, modelName, partNumber } = product
  if (!canonicalId || product.id !== listed.id || product.type !== listed.type ||
    (listed.canonicalId != null && listed.canonicalId !== canonicalId) ||
    listed.manufacturer !== manufacturer || listed.modelName !== modelName || listed.partNumber !== partNumber) return
  return { canonicalId, manufacturer, modelName, partNumber }
}

export function matchesIdentity(entry: CatalogIdentity, identity: CatalogIdentity) {
  return entry.canonicalId === identity.canonicalId && entry.manufacturer === identity.manufacturer &&
    entry.modelName === identity.modelName && entry.partNumber === identity.partNumber
}
