import { useId, type RefObject } from 'react'
import type { PartType } from '../pc-scan/types.ts'

const examples: Partial<Record<PartType, string>> = {
  CPU: '9600X', GPU: 'RTX 5060', MOTHERBOARD: 'B650M MORTAR', RAM: 'DDR5',
  STORAGE: '990 PRO', CASE: 'NR200', PSU: 'A650BN', COOLER: 'AK400',
}

type SearchBarProps = {
  type: PartType
  mode: 'product' | 'model'
  inputRef: RefObject<HTMLInputElement | null>
  helpId: string
  query: string
  composing: boolean
  onChange: (value: string) => void
  onComposing: (active: boolean) => void
  onResults: () => void
  onSearch: (page?: number, keyword?: string) => void
  onClose: () => void
}

export function CatalogSearchBar({ type, mode, inputRef, helpId, query, composing, onChange, onComposing, onResults, onSearch, onClose }: SearchBarProps) {
  const inputId = useId()
  const example = examples[type]
  const hint = mode === 'product' ? '제조사·모델명·부품번호' : '제조사·모델명'
  return <div className="catalog-search">
    <label htmlFor={inputId} className="visually-hidden">{mode === 'product' ? '부품 검색어' : '모델 검색어'}</label>
    <input id={inputId} ref={inputRef} type="search" autoFocus autoComplete="off" maxLength={100} value={query}
      aria-describedby={helpId} aria-keyshortcuts="ArrowDown" placeholder={example ? `${hint} (예: ${example})` : hint}
      onFocus={event => event.currentTarget.select()}
      onChange={(event) => onChange(event.target.value)}
      onCompositionStart={() => onComposing(true)}
      onCompositionEnd={() => onComposing(false)}
      onKeyDown={(event) => {
        // 바깥 PC 입력 폼이 제출되지 않도록 한다. 한글 조합을 끝내는 Enter는 검색하지 않는다.
        if (composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
        if (event.key === 'Enter') {
          event.preventDefault()
          onSearch()
        } else if (event.key === 'ArrowDown' && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
          event.preventDefault()
          onResults()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }} />
    <button type="button" className="button button--primary" onClick={() => onSearch()}>
      <svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" strokeLinecap="round" />
      </svg>
      검색
    </button>
    <button type="button" className="button button--ghost" onClick={() => {
      onSearch(0, '')
      inputRef.current?.focus()
    }}>전체 보기</button>
  </div>
}

export function CatalogSearchError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="catalog-search-error">
    <p role="alert" className="error">검색하지 못했습니다. {message}</p>
    {onRetry && <button type="button" className="button button--ghost" onClick={onRetry}>다시 검색</button>}
  </div>
}

export function CatalogPagination({ page, totalPages, busy, onChange }: {
  page: number; totalPages: number; busy: boolean; onChange: (page: number) => void
}) {
  if (totalPages <= 1) return null
  return <nav className="catalog-pagination" aria-label="부품 검색 페이지" aria-busy={busy}>
    <button type="button" className="button button--ghost" disabled={page === 0} aria-disabled={busy || page === 0}
      onClick={() => { if (!busy && page > 0) onChange(page - 1) }}>이전</button>
    <span>{page + 1} / {totalPages} 페이지</span>
    <button type="button" className="button button--ghost" disabled={page + 1 >= totalPages} aria-disabled={busy || page + 1 >= totalPages}
      onClick={() => { if (!busy && page + 1 < totalPages) onChange(page + 1) }}>다음</button>
  </nav>
}
