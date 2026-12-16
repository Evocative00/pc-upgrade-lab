import type { CatalogProduct } from './catalogTypes.ts'
import { formatKrw, formatKst } from './priceInsightPresentation.ts'
import { projectPrice } from './projectPrice.ts'
import './catalog-price.css'

export function CatalogPrice({ product, compact = false }: { product: CatalogProduct; compact?: boolean }) {
  const price = projectPrice(product)
  return <span className={`catalog-price${compact ? ' catalog-price--compact' : ''}`}>
    {price ? <strong className="catalog-price__amount">{formatKrw(price.amountKrw)}</strong>
      : <span className="catalog-price__missing">가격 미확인</span>}
  </span>
}

export function CatalogPriceSource({ product }: { product: CatalogProduct }) {
  const { currentPrice, referenceEstimate, priceStatus } = product
  const price = projectPrice(product)
  if (price?.source === 'PROJECT') return <p className="catalog-price-source muted">
    구성 비교를 위해 정한 금액입니다. 가격 판단과 이력에는 실제 관측 기록만 사용합니다.
    {currentPrice && <> 기존 기록 · <a href={currentPrice.sourceUrl} target="_blank" rel="noopener noreferrer">
      {currentPrice.sourceName}</a> · {formatKst(currentPrice.observedAt)} 관측</>}
    {referenceEstimate?.sourceQuotes.map((quote, index) => <a key={index}
      href={quote.sourceUrl} target="_blank" rel="noopener noreferrer"> 기초 자료 {index + 1}</a>)}
  </p>
  if (price?.source === 'OBSERVED' && currentPrice) return <p className="catalog-price-source muted">
    가격 출처 ·{' '}
    <a href={currentPrice.sourceUrl} target="_blank" rel="noopener noreferrer">{currentPrice.sourceName}</a>
    {' · '}{formatKst(currentPrice.observedAt)} 관측
  </p>
  if (price?.source === 'REFERENCE' && referenceEstimate) return <p className="catalog-price-source muted">
    {referenceEstimate.identityScope === 'SIMILAR_SPEC' ? '유사 제품 자료' : '가격 출처'} ·{' '}
    {referenceEstimate.sourceQuotes.map((quote, index) => (
      <a key={index} href={quote.sourceUrl} target="_blank" rel="noopener noreferrer">
        {quote.sourceName}{referenceEstimate.sourceQuotes.length > 1 && ` ${index + 1}`}
      </a>
    ))}
    {referenceEstimate.sourceDate && ` · ${referenceEstimate.sourceDate} 기준`}
  </p>
  return <p className="catalog-price-source muted">{priceStatus?.lookupStatus === 'UNAVAILABLE'
    ? '가격을 불러오지 못했습니다. 잠시 후 다시 조회해 주세요.'
    : '확인된 가격 자료가 없습니다.'}</p>
}
