import { useState } from 'react'
import { authKey, useAuth } from '../auth/authStore.ts'
import { openLogin } from '../auth/loginDialog.ts'
import { pcRepository } from '../pc/pcApi.ts'
import type { PcSummary } from '../pc/types.ts'
import { usePcQuery } from '../pc/usePcQuery.ts'
import { navigate, paths } from '../../lib/router.ts'
import { isPageNumber, pcStateKey } from '../../lib/pageState.ts'
import { usePageState } from '../../lib/usePageState.ts'
import { UpgradePlanner } from './UpgradePlanner.tsx'
import './planner.css'

const PAGE_SIZE = 20

function SavedPcList({ page, onPageChange }: { page: number; onPageChange: (page: number) => void }) {
  const [attempt, setAttempt] = useState(0)
  return <SavedPcListResults key={`${page}:${attempt}`} page={page} onPageChange={onPageChange}
    onRetry={() => setAttempt((current) => current + 1)} />
}

function SavedPcListResults({ page, onPageChange, onRetry }: {
  page: number
  onPageChange: (page: number) => void
  onRetry: () => void
}) {
  const query = usePcQuery(() => pcRepository.list(page, PAGE_SIZE))

  return <>
    {query.status === 'loading' && <p className="muted" role="status">저장한 PC를 불러오는 중…</p>}
    {query.status === 'error' && <div className="planner-main">
      <p className="error" role="alert">PC 목록을 불러오지 못했습니다: {query.message}</p>
      <button type="button" className="button button--ghost" onClick={onRetry}>다시 시도</button>
    </div>}
    {query.status === 'ready' && (query.data.items.length === 0 ? <p className="muted">{page === 0 ? '저장한 PC가 아직 없습니다. 새 PC로 시작해 주세요.' : '이 페이지에 PC가 없습니다.'}</p>
      : <ul className="pc-list">{query.data.items.map((pc: PcSummary) => <li key={pc.id}>
        <a className="pc-card" href={paths.upgradePc(pc.id)}>
          <strong className="pc-card__name">{pc.name}</strong>
          <span className="muted">이 PC로 플랜 시작 →</span>
        </a>
      </li>)}</ul>)}
    {(page > 0 || query.status === 'ready' && query.data.totalPages > 1) && <nav className="planner-pager" aria-label="저장한 PC 페이지">
      <button type="button" className="button button--ghost" disabled={page === 0}
        onClick={() => onPageChange(page - 1)}>이전</button>
      <span className="muted" role="status">{page + 1}페이지{query.status === 'ready' && ` · 전체 ${query.data.totalPages}페이지`}</span>
      <button type="button" className="button button--ghost" disabled={query.status !== 'ready' || page + 1 >= query.data.totalPages}
        onClick={() => onPageChange(page + 1)}>다음</button>
    </nav>}
  </>
}

export function UpgradeEntryPage() {
  const auth = useAuth()
  const [page, setPage] = usePageState('upgrade:page', 0, isPageNumber)

  return <div className="planner-entry">
    <header className="planner-heading"><div><h1>업그레이드 플랜</h1>
      <p className="muted">업그레이드할 PC를 골라 주세요.</p></div></header>
    <div className="planner-entry-options">
      <section className="panel planner-card"><h2>새 PC로 시작</h2>
        <p className="muted">직접 입력하거나 자동으로 불러옵니다.</p>
        <a className="button button--primary button--lg" href={paths.new()}>내 PC 불러오기·입력하기 →</a>
      </section>
      <section className="panel planner-card"><h2>저장한 PC로 시작</h2>
        {auth.status === 'loading' && <p className="muted">로그인 상태를 확인하는 중…</p>}
        {auth.status === 'signedOut' && <p className="muted">저장한 PC를 사용하려면 <button type="button" className="link-button" aria-haspopup="dialog" onClick={openLogin}>로그인</button>해 주세요.</p>}
        {(auth.status === 'signedIn' || auth.status === 'unavailable') &&
          <SavedPcList key={authKey(auth)} page={page} onPageChange={setPage} />}
      </section>
    </div>
  </div>
}

function SavedPcPlanner({ id, onRetry }: { id: number; onRetry: () => void }) {
  const query = usePcQuery(() => pcRepository.get(id))
  const choosePc = <a className="planner-back" href={paths.upgrade()}>← 다른 PC 선택</a>
  if (query.status === 'loading') return <>{choosePc}<p className="muted" role="status">PC 구성을 불러오는 중…</p></>
  if (query.status === 'error') return <div className="planner-main">
    {choosePc}
    <p className="error" role="alert">PC 구성을 불러오지 못했습니다: {query.message}</p>
    <button type="button" className="button button--ghost" onClick={onRetry}>다시 시도</button>
  </div>
  if (query.data === null) return <div className="empty"><p>PC를 찾을 수 없습니다.</p>
    <a href={paths.upgrade()}>다른 PC 선택하기</a></div>

  return <UpgradePlanner stateKey={pcStateKey(id)} pcName={query.data.name} parts={query.data.parts}
    choosePcHref={paths.upgrade()} onBackToPc={() => navigate(paths.edit(id))} />
}

export function UpgradeSavedPcPage({ id }: { id: number }) {
  const [attempt, setAttempt] = useState(0)
  return <div className="planner-page">
    <SavedPcPlanner key={attempt} id={id} onRetry={() => setAttempt((current) => current + 1)} />
  </div>
}
