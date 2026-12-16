import { useId, useState } from 'react'
import type { PartDraft } from '../pc/types.ts'
import { catalogDefaults } from '../pc/partDraft.ts'
import { formatValue, ramKitLabel, specificationRows } from './catalogPresentation.ts'
import { CatalogPrice, CatalogPriceSource } from './CatalogPrice.tsx'
import { MotherboardStorageDetail } from './MotherboardStorageDetail.tsx'
import { CatalogLinkedModel } from './CatalogLinkedModel.tsx'
import { PriceInsightSection } from './PriceInsightSection.tsx'
import { catalogProductRender, renderUrl } from './productRenders.ts'
import type { CatalogAttribution, CatalogDetail, CatalogModel, CatalogProduct } from './catalogTypes.ts'

export function CatalogAttributions({ items }: { items: CatalogAttribution[] }) {
  return (
    <div className="catalog-attribution muted">
      {items.map((item) => (
        <p key={`${item.url}-${item.license}`}>
          {item.notice}{' '}
          <a href={item.url} target="_blank" rel="noopener noreferrer">{item.name}</a>
          {' · '}<a href={item.licenseUrl} target="_blank" rel="noopener noreferrer">{item.license}</a>
        </p>
      ))}
    </div>
  )
}

function CatalogRender({ src, modelName }: { src: string; modelName: string }) {
  const [view, setView] = useState<'compact' | 'expanded' | 'failed'>('compact')
  if (view === 'failed') return null
  const expanded = view === 'expanded'
  return (
    <button type="button" className="catalog-render" aria-expanded={expanded}
      aria-label={`${modelName} AI 렌더 ${expanded ? '축소' : '확대'}`}
      onClick={() => setView(expanded ? 'compact' : 'expanded')}>
      <img src={src} alt={`${modelName} AI 렌더`} draggable={false} onError={() => setView('failed')} />
      <span>AI 렌더
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="8" cy="8" r="6" />
          <path d="M12.5 12.5 18 18M5.5 8h5" />
          {!expanded && <path d="M8 5.5v5" />}
        </svg>
      </span>
    </button>
  )
}

export function CatalogProductDetail({ detail, listed, onSelect, onRefresh, onSelectModel, current }: {
  current?: PartDraft
  detail: CatalogDetail
  listed: CatalogProduct
  onSelect: (product: CatalogProduct, specification: CatalogDetail['specification']) => void
  onRefresh: () => void
  onSelectModel?: (model: CatalogModel) => void
}) {
  const headingId = useId()
  const [showTrend, setShowTrend] = useState(false)
  const { product, specification, sources } = detail
  const render = catalogProductRender(product, specification, listed)
  const defaults = catalogDefaults(product.type, specification, current)
  const installed = defaults.capacityBytes === undefined ? current?.specs.capacityBytes : defaults.capacityBytes
  const quantity = defaults.quantity ?? current?.quantity ?? 1
  const capacity = typeof installed !== 'number' || !Number.isFinite(installed) || installed <= 0 ? '미확인'
    : product.type === 'RAM' ? formatValue(installed, 'GiB') : formatValue(installed / 1_000_000_000, 'GB')
  const kitSize = product.type === 'RAM' ? specification.moduleCount : null
  const autoQuantity = defaults.quantity !== undefined && defaults.quantity === kitSize
  const fillHint = defaults.capacityBytes != null ? (autoQuantity ? '자동 입력' : '용량 자동 입력')
    : autoQuantity ? '수량 자동 입력' : ''
  const partialKit = typeof kitSize === 'number' && Number.isSafeInteger(kitSize) && kitSize > 1 &&
    Number.isInteger(quantity) && quantity > 0 && quantity % kitSize !== 0
  const capacityMismatch = product.type === 'RAM' && typeof installed === 'number' && installed > 0 &&
    typeof specification.moduleCapacityBytes === 'number' && specification.moduleCapacityBytes > 0 &&
    installed !== specification.moduleCapacityBytes
  const specs = specificationRows(product.type, specification)
  const known = specs.filter(([, value]) => value !== '미확인' && value !== '해당 없음')
  const remaining = specs.filter(([, value]) => value === '미확인' || value === '해당 없음')
  const sourceNames = { BUILDCORES: 'BuildCores 원본', MANUFACTURER: '제조사 자료', MANUAL: '확인 자료' }

  return (
    <section className="catalog-detail" aria-labelledby={headingId}>
      <div className="catalog-detail__body">
        <div className="catalog-detail__identity">
          <p className="muted">{product.manufacturer}</p>
          <h3 id={headingId}>{product.modelName}</h3>
          <p className="muted">부품번호 {product.partNumber ?? '미확인'}</p>
          {render && <CatalogRender key={product.id} src={renderUrl(render)} modelName={product.modelName} />}
        </div>
        <CatalogPrice product={product} />
        <details className="catalog-trend" onToggle={event => setShowTrend(event.currentTarget.open)}>
          <summary>가격 판단 및 이력</summary>
          {showTrend && <>
            <CatalogPriceSource product={product} />
            <PriceInsightSection key={product.id} productId={product.id} />
          </>}
        </details>

        {product.type === 'RAM' && (
          <p className="notice">
            판매 단위 · {ramKitLabel(specification)}
          </p>
        )}
        {known.length > 0 && <>
          <h4>주요 제원</h4>
          <dl className="catalog-specs">
            {known.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </>}
        {remaining.length > 0 && <details className="catalog-extra">
          <summary>미확인·해당 없는 제원 {remaining.length}개</summary>
          <dl className="catalog-specs">
            {remaining.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </details>}
        {product.type === 'CPU' && (
          <p className="muted">TDP·기본 전력(PBP)·최대 터보 전력(MTP)은 서로 다른 공표값이며 실제 사용 전력과 다를 수 있습니다. 최대 부스트는 모든 코어의 동시 동작 클럭을 뜻하지 않습니다.</p>
        )}
        {product.type === 'GPU' && (
          <p className="muted">카드 공표 전력·권장 파워 용량은 실제 사용 전력과 다를 수 있습니다.</p>
        )}
        {product.type === 'STORAGE' && <p className="muted">판매 용량은 십진 GB 기준이며 Windows 표시 용량과 다를 수 있습니다. M.2는 장착 형태입니다. SATA·PCIe 인터페이스와 NVMe 프로토콜을 각각 확인해 주세요.</p>}
        {product.type === 'MOTHERBOARD' && <MotherboardStorageDetail key={product.id} productId={product.id} />}

        <CatalogLinkedModel key={`${product.id}:${product.modelId ?? ''}`} product={product} onSelectModel={onSelectModel} />
        <div className="catalog-sources">
          <span className="muted">제원 출처</span>
          {sources.map((source, index) => (
            <a key={`${source.sourceUrl}-${index}`} href={source.sourceUrl} target="_blank" rel="noopener noreferrer">
              {sourceNames[source.sourceName]} {index + 1}
            </a>
          ))}
        </div>
        <CatalogAttributions items={detail.attributions} />
      </div>
      <div className="catalog-commit">
        {(product.type === 'RAM' || product.type === 'STORAGE') && <p className="catalog-effect" role="status">
          <strong>연결 후</strong> 수량 {Number.isInteger(quantity) && quantity > 0 && quantity <= 64 ? `${quantity}개` : '확인 필요'}
          {' · '}개당 {capacity}{fillHint && ` (${fillHint})`}
        </p>}
        {capacityMismatch && <p className="catalog-effect catalog-effect--warning" role="status">
          개당 용량이 다릅니다. 입력한 {formatValue(installed, 'GiB')}와 제품의 {formatValue(specification.moduleCapacityBytes, 'GiB')}를 확인하세요.
        </p>}
        {partialKit ? <p className="catalog-effect" role="status">
          한 세트는 {kitSize}개입니다. 연결해도 장착 수량은 {quantity}개로 유지됩니다.
          {quantity < kitSize && <> 모두 장착했다면 연결 후 수량을 {kitSize}로 바꾸세요.</>}
        </p> : quantity > 1 && defaults.quantity === undefined && <p className="catalog-effect">이 항목의 {quantity}개 모두 같은 제품으로 연결합니다.</p>}
        <div className="catalog-picker__bar">
          <button type="button" className="button button--ghost" onClick={onRefresh}>가격·제원 새로고침</button>
          <button type="button" className="button button--primary" onClick={() => onSelect(product, specification)}>이 부품 연결</button>
        </div>
      </div>
    </section>
  )
}
