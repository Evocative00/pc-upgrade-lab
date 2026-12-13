import { useEffect, useRef, useState } from 'react'
import { isString } from '../../lib/pageState.ts'
import { usePageState } from '../../lib/usePageState.ts'
import { isExpandedId, isSearchMode, isSearchRequest } from './catalogSearchState.ts'
import type { PartType } from '../pc-scan/types.ts'
import { catalogClient } from './catalogClient.ts'
import { CatalogModelPicker } from './CatalogModelPicker.tsx'
import { CatalogSearchHelp } from './CatalogSearchHelp.tsx'
import { CatalogAttributions, CatalogProductDetail } from './CatalogProductDetail.tsx'
import { CatalogPrice } from './CatalogPrice.tsx'
import { CatalogPagination, CatalogSearchBar, CatalogSearchError } from './CatalogSearchControls.tsx'
import type { CatalogDetail, CatalogModel, CatalogPage, CatalogProduct } from './catalogTypes.ts'
import './catalog-picker.css'

type Props = {
  stateKey: string
  type: PartType
  initialQuery: string
  onSelect: (product: CatalogProduct) => void
  onSelectModel?: (model: CatalogModel) => void
  onClose: () => void
}

type SearchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; result: CatalogPage; keyword: string }
  | { status: 'error'; message: string }

type DetailState =
  | { status: 'idle' }
  | { status: 'loading'; product: CatalogProduct }
  | { status: 'done'; product: CatalogProduct; result: CatalogDetail }
  | { status: 'error'; product: CatalogProduct; message: string }

export function CatalogPicker({ stateKey, type, initialQuery, onSelect, onSelectModel, onClose }: Props) {
  const [query, setQuery] = usePageState(`${stateKey}query`, initialQuery.slice(0, 100), isString)
  const [mode, setMode] = usePageState(`${stateKey}mode`, 'product', isSearchMode)
  const [request, setRequest] = usePageState(`${stateKey}request`, null, isSearchRequest)
  const [expandedId, setExpandedId] = usePageState(`${stateKey}expanded`, null, isExpandedId)
  const [search, setSearch] = useState<SearchState>(() => ({ status: request ? 'loading' : 'idle' }))
  const [detail, setDetail] = useState<DetailState>({ status: 'idle' })
  const [detailAttempt, setDetailAttempt] = useState(0)
  const searchController = useRef<AbortController | null>(null)
  const detailController = useRef<AbortController | null>(null)
  const modelSelection = ['CPU', 'GPU', 'MOTHERBOARD', 'RAM', 'STORAGE'].includes(type) ? onSelectModel : undefined

  useEffect(() => () => {
    searchController.current?.abort()
    detailController.current?.abort()
  }, [])

  function clearDetail() {
    detailController.current?.abort()
    setDetail({ status: 'idle' })
    setExpandedId(null)
  }

  function runSearch(page = 0, keyword = query.trim()) {
    searchController.current?.abort()
    clearDetail()
    setSearch({ status: 'loading' })
    setRequest({ page, keyword })
  }

  useEffect(() => {
    if (request === null || mode !== 'product') return
    const controller = new AbortController()
    searchController.current = controller
    catalogClient.search(type, request.keyword, { page: request.page, signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setSearch({ status: 'done', result, keyword: request.keyword })
    }, (error: unknown) => {
      if (!controller.signal.aborted) setSearch({
        status: 'error',
        message: error instanceof Error ? error.message : '부품 검색 중 오류가 발생했습니다.',
      })
    })
    return () => controller.abort()
  }, [request, mode, type])

  function showDetail(product: CatalogProduct) {
    detailController.current?.abort()
    setExpandedId(product.id)
    setDetailAttempt((attempt) => attempt + 1)
    setDetail({ status: 'loading', product })
  }

  useEffect(() => {
    if (search.status !== 'done' || expandedId === null || mode !== 'product') return
    const product = search.result.items.find((item) => item.id === expandedId)
    if (!product) return
    const controller = new AbortController()
    detailController.current = controller
    catalogClient.get(product.id, controller.signal).then((result) => {
      if (result.product.type !== type) {
        if (!controller.signal.aborted) setDetail({ status: 'error', product, message: '현재 입력 항목과 부품 종류가 다릅니다.' })
        return
      }
      if (!controller.signal.aborted) setDetail({ status: 'done', product, result })
    }, (error: unknown) => {
      if (!controller.signal.aborted) setDetail({ status: 'error', product,
        message: error instanceof Error ? error.message : '상세 정보를 불러오지 못했습니다.' })
    })
    return () => controller.abort()
  }, [expandedId, detailAttempt, search, mode, type])

  function changeQuery(value: string) {
    searchController.current?.abort()
    clearDetail()
    setQuery(value)
    setRequest(null)
    setSearch({ status: 'idle' })
  }

  function showModels() {
    searchController.current?.abort()
    clearDetail()
    setSearch({ status: 'idle' })
    setMode('model')
  }

  return (
    <section className="catalog-picker" aria-label="부품 카탈로그 검색">
      {modelSelection && <div className="catalog-modes" role="group" aria-label="확인 범위">
        <button type="button" className="button" aria-pressed={mode === 'product'} onClick={() => {
          if (mode === 'product') return
          setSearch({ status: request ? 'loading' : 'idle' })
          setMode('product')
        }}>제품 연결</button>
        <button type="button" className="button" aria-pressed={mode === 'model'} onClick={showModels}>모델만 확인</button>
      </div>}
      {mode === 'model' && modelSelection ? <CatalogModelPicker stateKey={stateKey} type={type} initialQuery={query}
        onSelect={modelSelection} onClose={onClose} /> : <>
      <p className="muted">정확한 판매 제품을 찾아 가격과 제원을 확인한 뒤 내 PC에 연결하세요.</p>
      <CatalogSearchBar mode="product" query={query} onChange={changeQuery} onSearch={runSearch} onClose={onClose} />
      {search.status === 'idle' && <p className="catalog-search-hint muted">검색어를 입력하거나 ‘전체 보기’로 등록된 제품을 살펴보세요.</p>}
      {search.status === 'loading' && <p role="status" className="catalog-loading muted">제품을 찾는 중…</p>}
      {search.status === 'error' && <CatalogSearchError message={search.message}
        onRetry={request ? () => runSearch(request.page, request.keyword) : undefined} />}
      {search.status === 'done' && <>
        <p role="status" className="catalog-count muted">
          {search.keyword ? `‘${search.keyword}’ 검색 결과` : '등록 제품'} <strong>{search.result.totalElements}개</strong>
        </p>
        {search.result.items.length === 0 ? (
          <CatalogSearchHelp type={type} mode="product" onShowModels={modelSelection ? showModels : undefined} />
        ) : (
          <ul className="catalog-picker__results">
            {search.result.items.map((product) => {
              // 상세 정보는 목록 맨 아래가 아니라 누른 부품 바로 아래에 펼친다. 다시 누르면 접는다.
              const expanded = expandedId === product.id
              return (
                <li key={product.id}>
                  <button type="button" aria-expanded={expanded} onClick={() => expanded ? clearDetail() : showDetail(product)}>
                    <span className="catalog-result__title"><span className="muted">{product.manufacturer}</span> {product.modelName}</span>
                    <span className="catalog-picker__meta muted">
                      <CatalogPrice product={expanded && detail.status === 'done' ? detail.result.product : product} />
                      <span className="catalog-result__action">상세 {expanded ? '접기' : '보기'}</span>
                    </span>
                  </button>
                  {expanded && <div className="catalog-picker__inline-detail">
                    {(detail.status === 'idle' || detail.status === 'loading') && <p role="status" className="catalog-loading muted">{product.modelName} 상세 조회 중…</p>}
                    {detail.status === 'error' && <div className="catalog-search-error">
                      <p role="alert" className="error">{detail.message}</p>
                      <button type="button" className="button" onClick={() => void showDetail(detail.product)}>상세 다시 조회</button>
                    </div>}
                    {detail.status === 'done' && <CatalogProductDetail detail={detail.result} onSelect={onSelect}
                      onSelectModel={modelSelection} onRefresh={() => void showDetail(detail.product)} />}
                  </div>}
                </li>
              )
            })}
          </ul>
        )}
        <CatalogPagination page={search.result.page} totalPages={search.result.totalPages}
          onChange={(page) => runSearch(page, search.keyword)} />
      </>}
      {(detail.status === 'done' || search.status === 'done') && (
        <CatalogAttributions items={detail.status === 'done' ? detail.result.attributions
          : search.status === 'done' ? search.result.attributions : []} />
      )}
      </>}
    </section>
  )
}
