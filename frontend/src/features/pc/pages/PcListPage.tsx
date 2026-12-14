import { useState } from 'react'
import { isPageNumber } from '../../../lib/pageState.ts'
import { usePageState } from '../../../lib/usePageState.ts'
import { paths } from '../../../lib/router.ts'
import { authKey, useAuth } from '../../auth/authStore.ts'
import { openLogin } from '../../auth/loginDialog.ts'
import { pcRepository } from '../pcApi.ts'
import type { PcSummary } from '../types.ts'
import { usePcQuery } from '../usePcQuery.ts'

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

// 목록 API는 요약(이름·날짜)만 돌려주므로 부품 정보는 상세 화면에서 보여 준다.
function PcCard({ pc }: { pc: PcSummary }) {
  return (
    <li>
      <a className="pc-card" href={paths.detail(pc.id)}>
        <strong className="pc-card__name">{pc.name}</strong>
        <span className="pc-card__meta muted">
          <span>수정 {formatDate(pc.updatedAt)}</span>
          <span>등록 {formatDate(pc.createdAt)}</span>
        </span>
      </a>
    </li>
  )
}

const PAGE_SIZE = 20

function PcListResults({
  page,
  onPageChange,
  onRetry,
}: {
  page: number
  onPageChange: (page: number) => void
  onRetry: () => void
}) {
  const query = usePcQuery(() => pcRepository.list(page, PAGE_SIZE))
  const showPagination = page > 0 || (query.status === 'ready' && query.data.totalPages > 1)
  const hasNextPage = query.status === 'ready' && page + 1 < query.data.totalPages

  return (
    <>
      {query.status === 'error' && (
        <div>
          <p className="error" role="alert">
            목록을 불러오지 못했습니다: {query.message}
          </p>
          <button type="button" className="button button--ghost" onClick={onRetry}>
            다시 시도
          </button>
        </div>
      )}
      {query.status === 'ready' &&
        (query.data.items.length === 0 ? (
          <div className="empty">
            <p>{page === 0 ? '아직 저장한 PC가 없습니다.' : '이 페이지에는 PC가 없습니다.'}</p>
            <p className="muted">
              {page === 0
                ? '새 PC를 등록하고 부품을 직접 입력하거나 자동 인식으로 불러와 보세요.'
                : '이전 페이지로 이동해 주세요.'}
            </p>
          </div>
        ) : (
          <ul className="pc-list">
            {query.data.items.map((pc) => (
              <PcCard key={pc.id} pc={pc} />
            ))}
          </ul>
        ))}

      {/* 결과가 비었거나 요청이 실패해도 이전 페이지로 돌아갈 수 있게 유지한다. */}
      <nav className="page-head" aria-label="PC 목록 페이지">
        {showPagination && <button
          type="button"
          className="button button--ghost"
          disabled={page === 0}
          onClick={() => onPageChange(page - 1)}
        >
          이전 페이지
        </button>}
        <p className="muted" role="status" aria-live="polite" aria-atomic="true">
          {query.status === 'loading' && `${page + 1}페이지 불러오는 중…`}
          {query.status === 'error' && `${page + 1}페이지를 불러오지 못했습니다.`}
          {query.status === 'ready' &&
            (!showPagination
              ? `저장된 PC ${query.data.totalElements}대`
              : `${page + 1}페이지 · 전체 ${query.data.totalPages}페이지 · PC ${query.data.totalElements}대`)}
        </p>
        {showPagination && <button
          type="button"
          className="button button--ghost"
          disabled={!hasNextPage}
          onClick={() => onPageChange(page + 1)}
        >
          다음 페이지
        </button>}
      </nav>
    </>
  )
}

function LoginRequired() {
  return (
    <div className="empty">
      <p>로그인하면 계정에 저장한 PC를 볼 수 있습니다.</p>
      <p className="muted">PC 구성은 로그인 없이 시작하고, 저장할 때 로그인할 수 있습니다.</p>
      <button type="button" className="button button--primary" aria-haspopup="dialog" onClick={openLogin}>
        로그인
      </button>
    </div>
  )
}

export function PcListPage() {
  const auth = useAuth()
  const [page, setPage] = usePageState('pcs:page', 0, isPageNumber)
  const [attempt, setAttempt] = useState(0)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>내 PC</h1>
        </div>
        <a className="button button--primary button--lg" href={paths.new()}>
          새 PC 등록
        </a>
      </div>

      {/* 로그아웃·세션 만료(401) 때는 이전 회원의 목록을 보여 주지 않는다. */}
      {auth.status === 'loading' && <p className="muted">로그인 상태를 확인하는 중…</p>}
      {auth.status === 'signedOut' && <LoginRequired />}
      {/* usePcQuery는 한 번만 조회하므로 페이지 이동·재시도·회원 전환 때 결과 영역을 새로 연다. */}
      {(auth.status === 'signedIn' || auth.status === 'unavailable') && (
        <PcListResults
          key={`${authKey(auth)}:${page}:${attempt}`}
          page={page}
          onPageChange={setPage}
          onRetry={() => setAttempt((current) => current + 1)}
        />
      )}
    </>
  )
}
