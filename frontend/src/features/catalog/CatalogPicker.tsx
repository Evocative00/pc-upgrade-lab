import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { isString } from '../../lib/pageState.ts'
import { usePageState } from '../../lib/usePageState.ts'
import type { PartType } from '../pc-scan/types.ts'
import type { PartDraft } from '../pc/types.ts'
import { catalogClient } from './catalogClient.ts'
import { catalogModelClient } from './catalogModelClient.ts'
import { isExpandedId, isSearchMode, isSearchRequest } from './catalogSearchState.ts'
import { catalogSpecSummary } from './catalogPresentation.ts'
import { CatalogModelPreview, ManualEntry } from './CatalogModelPicker.tsx'
import { CatalogSearchHelp } from './CatalogSearchHelp.tsx'
import { CatalogAttributions, CatalogProductDetail } from './CatalogProductDetail.tsx'
import { CatalogPrice } from './CatalogPrice.tsx'
import { CatalogPagination, CatalogSearchBar, CatalogSearchError } from './CatalogSearchControls.tsx'
import type { CatalogDetail, CatalogModel, CatalogModelPage, CatalogPage, CatalogProduct, CatalogSpecification } from './catalogTypes.ts'
import './catalog-picker.css'

type Props = {
  stateKey: string
  type: PartType
  initialQuery: string
  current?: PartDraft
  onSelect: (product: CatalogProduct, specification: CatalogSpecification) => void
  onSelectModel?: (model: CatalogModel) => void
  onManual?: (name: string) => void
  onClose: () => void
}

type Mode = 'product' | 'model'
type Page = CatalogPage | CatalogModelPage
type SearchState = { status: 'loading'; previous?: Page; paging?: boolean } | { status: 'done'; page: Page } | { status: 'error'; message: string }

// 탭마다 마지막으로 본 페이지와 후보를 기억한다. 저장한 키만 복원하고 가격과 제원은 다시 조회한다.
function useCriteria(key: string, mode: Mode, initialQuery: string) {
  const model = mode === 'model'
  const [query, setQuery] = usePageState(key + (model ? 'modelQuery' : 'query'), initialQuery.slice(0, 100), isString)
  const [request, setRequest] = usePageState(key + (model ? 'modelRequest' : 'request'), { page: 0, keyword: query.trim() }, isSearchRequest)
  const [previewId, setPreviewId] = usePageState(key + (model ? 'modelPreview' : 'expanded'), null, isExpandedId)
  return { query, setQuery, request, setRequest, previewId, setPreviewId }
}

export function CatalogPicker(props: Props) {
  const { stateKey, initialQuery, onSelectModel, type } = props
  const canUseModel = !!onSelectModel && ['CPU', 'GPU', 'MOTHERBOARD', 'RAM', 'STORAGE'].includes(type)
  const [savedMode, setMode] = usePageState(stateKey + 'mode', 'product', isSearchMode)
  const mode = canUseModel ? savedMode : 'product'
  const product = useCriteria(stateKey, 'product', initialQuery)
  const model = useCriteria(stateKey, 'model', initialQuery)

  // 일반 탭 이동은 기존 검색을 보존한다. 결과가 없을 때 같은 검색어로 찾기를 선택한 경우에만 복사한다.
  function searchOtherMode() {
    const from = mode === 'product' ? product : model
    const to = mode === 'product' ? model : product
    const keyword = from.query.trim()
    to.setQuery(keyword)
    to.setRequest({ keyword, page: 0 })
    to.setPreviewId(null)
    setMode(mode === 'product' ? 'model' : 'product')
  }

  return <section className="catalog-picker" aria-label="부품 카탈로그 검색">
    <CatalogBrowser key={mode} {...props} mode={mode} criteria={mode === 'product' ? product : model}
      onMode={canUseModel ? setMode : undefined} onSwitch={canUseModel ? searchOtherMode : undefined} />
  </section>
}

type BrowserProps = Props & {
  mode: Mode
  criteria: ReturnType<typeof useCriteria>
  onMode?: (mode: Mode) => void
  onSwitch?: () => void
}

function CatalogBrowser({ mode, type, criteria, current, onClose, onSelect, onSelectModel, onManual, onMode, onSwitch }: BrowserProps) {
  const { query, setQuery, request, setRequest, previewId, setPreviewId } = criteria
  const [search, setSearch] = useState<SearchState>({ status: 'loading' })
  const [composing, setComposing] = useState(false)
  const [manual, setManual] = useState(false)
  const [detail, setDetail] = useState<CatalogDetail | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const helpId = useId()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const focusAfterPage = useRef(false)
  const shown = search.status === 'done' ? search.page : search.status === 'loading' ? search.previous : null
  const result = !composing && search.status === 'done' ? search.page : null
  const pagination = search.status === 'loading' && search.paging ? search.previous : result
  const currentId = mode === 'product' ? current?.catalogProductId : current?.catalogModelId
  const items = result?.items
  const candidate = items?.find(item => item.id === previewId) ?? items?.find(item => item.id === currentId) ?? items?.[0]
  const productId = !manual && candidate && !('kind' in candidate) ? candidate.id : null
  const preview = detail && detail.product.id === productId ? detail : null
  const keyword = request?.keyword ?? query.trim()
  const selectedId = !manual ? candidate?.id : undefined

  // 마지막으로 열었던 후보가 접힌 영역에 있어도 목록과 상세의 선택 표시를 맞춘다.
  useLayoutEffect(() => {
    if (search.status === 'loading') return
    const selected = list.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (focusAfterPage.current) {
      focusAfterPage.current = false
      const active = document.activeElement
      if (!active || active === document.body || active.closest('.catalog-pagination')) {
        const target = selected ?? input.current
        target?.focus({ preventScroll: true })
      }
    }
    selected?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, search])

  // 이전에 열었던 페이지가 사라졌다면 빈 검색으로 오인하지 않게 첫 페이지부터 다시 표시한다.
  const restartSearch = useEffectEvent((previous: typeof request) => {
    if (previous && request === previous) setRequest({ keyword: previous.keyword, page: 0 })
  })

  // 입력 중에는 이전 목록을 읽기 전용으로 유지한다. 검색 버튼과 페이지 이동은 지연하지 않는다.
  useEffect(() => {
    if (composing) return
    const controller = new AbortController()
    const options = { page: request?.page ?? 0, signal: controller.signal }
    async function load() {
      try {
        const page = mode === 'model'
          ? await catalogModelClient.search(type, keyword, options)
          : await catalogClient.search(type, keyword, { ...options,
            includeSpecifications: ['CPU', 'GPU', 'MOTHERBOARD', 'RAM'].includes(type) })
        if (!controller.signal.aborted) {
          if (page.page > 0 && page.page >= page.totalPages) {
            restartSearch(request)
            return
          }
          if (list.current) list.current.scrollTop = 0
          setSearch({ status: 'done', page })
        }
      } catch (error) {
        if (!controller.signal.aborted) setSearch({ status: 'error', message: error instanceof Error ? error.message : '부품 조회 오류' })
      }
    }
    const timer = request ? undefined : setTimeout(load, 250)
    if (request) void load()
    return () => { clearTimeout(timer); controller.abort() }
  }, [keyword, query, request, type, mode, composing])

  useEffect(() => {
    if (!productId) return
    const controller = new AbortController()
    catalogClient.get(productId, controller.signal).then(response => {
      if (controller.signal.aborted) return
      if (response.product.type !== type || response.product.id !== productId) setFailure('선택한 제품과 상세 정보가 다릅니다.')
      else setDetail(response)
    }, error => {
      if (!controller.signal.aborted) setFailure(error instanceof Error ? error.message : '상세 정보를 불러오지 못했습니다.')
    })
    return () => controller.abort()
  }, [productId, type, revision])

  function resetPreview() {
    setDetail(null)
    setFailure(null)
    setManual(false)
  }

  function searchFor(value: string, page?: number, paging = false) {
    if (page === undefined && request === null && value === query) return
    focusAfterPage.current = paging
    resetPreview()
    setPreviewId(null)
    setQuery(value)
    setRequest(page === undefined ? null : { keyword: value.trim(), page })
    setSearch(previous => ({ status: 'loading', paging, previous: previous.status === 'done' ? previous.page :
      previous.status === 'loading' ? previous.previous : undefined }))
  }

  function refresh() {
    resetPreview()
    setRevision(value => value + 1)
  }

  function moveCandidate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!items?.length || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null
    if (next === null) return
    event.preventDefault()
    if (next < 0) input.current?.focus()
    if (items[next] && items[next].id !== selectedId) {
      resetPreview()
      setPreviewId(items[next].id)
      list.current?.children[next]?.querySelector('button')?.focus()
    }
  }

  const noun = mode === 'product' ? '제품' : '모델'
  return <>
    <div className="catalog-toolbar">
      {onMode && <div className="catalog-modes" role="group" aria-label="확인 범위">
        <button type="button" aria-pressed={mode === 'product'} onClick={() => onMode('product')}>제품 연결</button>
        <button type="button" aria-pressed={mode === 'model'} onClick={() => onMode('model')}>모델만 확인</button>
      </div>}
      <CatalogSearchBar type={type} mode={mode} query={query} inputRef={input} helpId={helpId} composing={composing}
        onChange={value => searchFor(value)} onComposing={setComposing}
        onResults={() => result && list.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus()}
        onSearch={(page = 0, value = query) => searchFor(value, page)} onClose={onClose} />
      {onManual && <button type="button" className="button button--ghost" aria-pressed={manual}
        onClick={() => { resetPreview(); setManual(!manual) }}>직접 입력</button>}
    </div>
    <div id={helpId} className="catalog-search-guide">
      <span>{mode === 'product' ? '제품을 연결하면 가격과 제원이 내 PC에 반영됩니다.'
        : '모델이나 규격만 기록합니다. 제품 가격은 합계에서 제외됩니다.'}</span>
      <span>↓ 목록으로 이동 · ↑ ↓ 후보 비교 · Esc 닫기</span>
    </div>
    <div className="catalog-workspace">
      <div className="catalog-list">
        <div className="catalog-list__head">
          <p role="status" aria-atomic="true">{result ? <>{keyword ? '검색 결과' : '등록 ' + noun} <strong>{result.totalElements}개</strong>
            {keyword && result.totalElements > 1 && ' · 관련도순'}
            {result.totalPages > 1 && <span className="visually-hidden"> {result.page + 1} / {result.totalPages} 페이지</span>}</>
            : search.status === 'error' ? '조회 실패' : composing ? '검색어 입력 중' : '검색 중…'}
          </p>
          {mode === 'product' && <span>가격</span>}
        </div>
        {search.status === 'error' ? <CatalogSearchError message={search.message} onRetry={() => searchFor(query, request?.page ?? 0)} />
          : result && result.items.length === 0 ? <CatalogSearchHelp type={type} keyword={keyword} mode={mode} onSwitch={onSwitch}
              onSearch={value => { searchFor(value, 0); input.current?.focus() }} />
          : <ul ref={list} className="catalog-picker__results" aria-label={noun + ' 후보'} aria-busy={!result}>
            {shown?.items.map((item, index) => {
              const specs = shown && 'specifications' in shown ? shown.specifications?.[item.id] : undefined
              const summary = 'kind' in item ? item.kind === 'RAM_SPEC_GROUP' ? 'RAM 규격군' : item.family || item.series
                : catalogSpecSummary(type, specs) || item.partNumber
              const selected = selectedId === item.id
              return <li key={item.id}>
                <button type="button" className="catalog-result" aria-pressed={selected} disabled={!result}
                  tabIndex={candidate?.id === item.id ? 0 : -1} onKeyDown={event => moveCandidate(event, index)}
                  onClick={() => {
                    if (selected) return
                    resetPreview()
                    setPreviewId(item.id)
                  }}>
                  <span className="catalog-result__body">
                    <span className="catalog-result__title"><span>{item.manufacturer}</span> {item.modelName}</span>
                    {summary && <span className="catalog-result__summary">{summary}</span>}
                  </span>
                  {currentId === item.id && <span className="catalog-result__current">현재</span>}
                  {!('kind' in item) && <CatalogPrice compact product={preview?.product.id === item.id ? preview.product : item} />}
                </button>
              </li>
            })}
          </ul>}
        {pagination && <CatalogPagination page={pagination.page} totalPages={pagination.totalPages} busy={!result}
          onChange={page => searchFor(query, page, true)} />}
        {result && 'attributions' in result && result.attributions.length > 0 && <CatalogAttributions items={result.attributions} />}
      </div>
      <div className="catalog-preview" aria-label="선택 후보" role="region" key={manual ? 'manual' : candidate?.id}>
        {manual && onManual ? <ManualEntry initial={query} current={current} onManual={onManual} />
          : !candidate ? <div className="catalog-placeholder">{result || search.status === 'error'
            ? <><strong>부품 이름으로 계속하기</strong>
                <p>이름만 입력하면 제품 가격과 상세 제원은 연결되지 않습니다.</p>
                {onManual && <button type="button" className="button button--ghost" onClick={() => setManual(true)}>이름 직접 입력</button>}</>
            : <p>목록을 불러오는 중…</p>}</div>
          : 'kind' in candidate && onSelectModel ? <CatalogModelPreview model={candidate} current={current} onSelect={onSelectModel} />
          : failure ? <div className="catalog-search-error"><p className="error" role="alert">{failure}</p>
              <button type="button" className="button" onClick={refresh}>상세 다시 조회</button></div>
          : preview && !('kind' in candidate) ? <CatalogProductDetail detail={preview} listed={candidate}
              onSelect={onSelect} onSelectModel={onSelectModel} onRefresh={refresh} current={current} />
          : <p className="catalog-loading" role="status">{candidate.modelName} 상세 조회 중…</p>}
      </div>
    </div>
  </>
}
