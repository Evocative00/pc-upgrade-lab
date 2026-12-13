import { useEffect, useRef, useState } from 'react'
import { isString } from '../../lib/pageState.ts'
import { usePageState } from '../../lib/usePageState.ts'
import { isSearchRequest } from './catalogSearchState.ts'
import type { PartType } from '../pc-scan/types.ts'
import { catalogModelClient } from './catalogModelClient.ts'
import { CatalogPagination, CatalogSearchBar, CatalogSearchError } from './CatalogSearchControls.tsx'
import { CatalogSearchHelp } from './CatalogSearchHelp.tsx'
import type { CatalogModel, CatalogModelPage } from './catalogTypes.ts'

export function CatalogModelPicker({ stateKey, type, initialQuery, onSelect, onClose }: {
  stateKey: string; type: PartType; initialQuery: string; onSelect: (model: CatalogModel) => void; onClose: () => void
}) {
  const [query, setQuery] = usePageState(`${stateKey}modelQuery`, initialQuery.slice(0, 100), isString)
  const [request, setRequest] = usePageState(`${stateKey}modelRequest`, null, isSearchRequest)
  const [result, setResult] = useState<CatalogModelPage | null>(null)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(request !== null)
  const [error, setError] = useState<string | null>(null)
  const controllerRef = useRef<AbortController | null>(null)
  useEffect(() => () => controllerRef.current?.abort(), [])

  function search(page = 0, term = query.trim()) {
    controllerRef.current?.abort()
    setLoading(true); setError(null); setResult(null)
    setRequest({ page, keyword: term })
  }

  useEffect(() => {
    if (request === null) return
    const controller = new AbortController()
    controllerRef.current = controller
    catalogModelClient.search(type, request.keyword, { page: request.page, signal: controller.signal }).then((response) => {
      if (!controller.signal.aborted) { setResult(response); setKeyword(request.keyword); setLoading(false) }
    }, (failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : '모델 조회 실패')
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [request, type])
  function changeQuery(value: string) {
    controllerRef.current?.abort()
    setQuery(value)
    setRequest(null)
    setResult(null)
    setError(null)
    setLoading(false)
  }

  return <section className="catalog-model-picker" aria-label="부품 모델 확인">
    <p className="muted">선택하면 {type === 'RAM' ? '모델명이나 RAM 규격' : '모델명'}만 기록하고 기존 제품과 가격 연결을 해제합니다.</p>
    <CatalogSearchBar mode="model" query={query} onChange={changeQuery} onSearch={search} onClose={onClose} />
    {!loading && !result && !error && <p className="catalog-search-hint muted">검색어를 입력하거나 ‘전체 보기’로 등록된 모델을 살펴보세요.</p>}
    {loading && <p className="catalog-loading muted" role="status">모델을 찾는 중…</p>}
    {error && <CatalogSearchError message={error} onRetry={request ? () => search(request.page, request.keyword) : undefined} />}
    {result && <>
      <p className="catalog-count muted" role="status">
        {keyword ? `‘${keyword}’ 검색 결과` : '등록 모델'} <strong>{result.totalElements}개</strong>
      </p>
      {result.items.length === 0 ? <CatalogSearchHelp type={type} mode="model" /> :
      <ul className="catalog-picker__results">{result.items.map((model) => <li key={model.id}>
        <button type="button" onClick={() => onSelect(model)}>
          <span className="catalog-result__title"><span className="muted">{model.manufacturer}</span> {model.modelName}</span>
          <span className="catalog-result__action">
            {model.kind === 'RAM_SPEC_GROUP' ? '규격군으로 기록' : '모델로 기록'} <span aria-hidden="true">→</span>
          </span>
        </button>
      </li>)}</ul>}
      <CatalogPagination page={result.page} totalPages={result.totalPages} onChange={(page) => search(page, keyword)} />
    </>}
  </section>
}
