import { formatProjectPrice, isCurrentPriceIncluded } from './catalogPresentation.ts'
import type { CatalogProduct, ReferenceEstimate } from './catalogTypes.ts'
import { formatKst } from './priceInsightPresentation.ts'
import './catalog-price.css'

const referenceLabels: Record<ReferenceEstimate['basis'], string> = {
  HISTORICAL_RETAIL: '지난 판매가',
  MODEL_RETAIL_REFERENCE: '모델 참고가',
  LAUNCH_PRICE: '출시가',
  SIMILAR_PART_ESTIMATE: '참고 추정가',
}

// 합계와 같은 기준으로 표시한다. 만료·조회 실패 때 남아 있는 관측값은 현재가로 보이지 않게 한다.
export function CatalogPrice({ product, compact = false }: { product: CatalogProduct; compact?: boolean }) {
  const { currentPrice, referenceEstimate, priceStatus } = product
  const current = isCurrentPriceIncluded(product)
  const kind = currentPrice
    ? current ? '현재가' : '지난 판매가'
    : referenceEstimate ? referenceLabels[referenceEstimate.basis] : null
  const unavailable = priceStatus?.lookupStatus === 'UNAVAILABLE'
  const status = unavailable ? '조회 실패' : priceStatus?.freshness === 'STALE' ? '갱신 필요' : null
  return <span className={`catalog-price${compact ? ' catalog-price--compact' : ''}`}>
    {kind ? <>
      <span className={`catalog-price__kind${current ? ' catalog-price__kind--current' : ''}`}>
        {kind}{status && !compact && ` · ${status}`}
      </span>
      <strong className="catalog-price__amount">{formatProjectPrice(product)}</strong>
    </> : <span className="catalog-price__missing">{unavailable ? '조회 실패' : '가격 미확인'}</span>}
  </span>
}

export function CatalogPriceSource({ product }: { product: CatalogProduct }) {
  const { currentPrice, referenceEstimate, priceStatus } = product
  if (currentPrice) return <p className="catalog-price-source muted">
    <a href={currentPrice.sourceUrl} target="_blank" rel="noopener noreferrer">{currentPrice.sourceName}</a>
    {' · '}{formatKst(currentPrice.observedAt)} 관측
    {!isCurrentPriceIncluded(product) && ' · 현재 상품가 합계에서 제외'}
  </p>
  if (referenceEstimate) return <p className="catalog-price-source muted">
    {referenceEstimate.sourceQuotes.map((quote, index) => (
      <a key={index} href={quote.sourceUrl} target="_blank" rel="noopener noreferrer">
        {quote.sourceName}{referenceEstimate.sourceQuotes.length > 1 && ` ${index + 1}`}
      </a>
    ))}
    {referenceEstimate.sourceDate && ` · ${referenceEstimate.sourceDate} 기준`} · 참고 합계에만 적용
  </p>
  return <p className="catalog-price-source muted">{priceStatus?.lookupStatus === 'UNAVAILABLE'
    ? '가격을 불러오지 못했습니다. 잠시 후 다시 조회해 주세요.'
    : '등록된 가격이 없어 합계에서 제외됩니다.'}</p>
}
