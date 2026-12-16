import { useState } from 'react'
import { PcMark } from '../../../components/PcMark.tsx'
import { isPageNumber } from '../../../lib/pageState.ts'
import { paths } from '../../../lib/router.ts'
import { usePageState } from '../../../lib/usePageState.ts'
import { authKey, useAuth } from '../../auth/authStore.ts'
import { openLogin } from '../../auth/loginDialog.ts'
import { pcRepository } from '../pcApi.ts'
import type { PcSummary } from '../types.ts'
import { usePcQuery } from '../usePcQuery.ts'
import './pc-directory.css'

type DirectoryMode = 'manage' | 'upgrade'

const PAGE_SIZE = 20
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function PcDate({ label, iso }: { label: string; iso: string }) {
  const timestamp = Date.parse(iso)
  return <span className="pc-directory__date">
    <span className="visually-hidden">{label} </span>
    {Number.isFinite(timestamp) ? <time dateTime={iso}>{dateFormat.format(timestamp)}</time> : '—'}
  </span>
}

// 상세 조회 없이 목록 API의 이름과 날짜만 표시한다. 한 행에 하나의 이동 경로를 둔다.
function PcRows({ items, mode }: { items: PcSummary[]; mode: DirectoryMode }) {
  const upgrade = mode === 'upgrade'
  return <>
    {!upgrade && <div className="pc-directory__columns" aria-hidden="true">
      <span>PC 이름</span><span>최근 수정</span><span>등록일</span>
    </div>}
    <ul className="pc-directory__list" aria-label={upgrade ? '업그레이드할 PC 선택' : '저장한 PC'}>
      {items.map(pc => (
        <li key={pc.id}>
          <a className="pc-directory__row" href={upgrade ? paths.upgradePc(pc.id) : paths.detail(pc.id)}>
            <strong className="pc-directory__name"><PcMark size={24} />{pc.name}</strong>
            <PcDate label="최근 수정" iso={pc.updatedAt} />
            {!upgrade && <PcDate label="등록일" iso={pc.createdAt} />}
            <span className="pc-directory__action">
              {upgrade ? '예산·목적 선택' : '상세 보기'}
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2.5 9h13M10 3.5 15.5 9 10 14.5" />
              </svg>
            </span>
          </a>
        </li>
      ))}
    </ul>
  </>
}

function DirectoryResults({ mode, page, onPageChange }: {
  mode: DirectoryMode
  page: number
  onPageChange: (page: number) => void
}) {
  const [attempt, setAttempt] = useState(0)
  const query = usePcQuery(() => pcRepository.list(page, PAGE_SIZE), attempt)
  const data = query.status === 'ready' ? query.data : null
  const upgrade = mode === 'upgrade'
  // 다음 페이지에서 오류가 발생하거나 마지막 PC가 삭제돼도 이전 페이지로 돌아갈 수 있게 한다.
  const paginate = page > 0 || (data !== null && data.totalPages > 1)
  return <>
    {query.status === 'loading' && <p className="pc-directory__notice" role="status">저장한 PC를 불러오는 중…</p>}
    {query.status === 'error' && <div className="pc-directory__notice">
      <p className="error" role="alert">PC 목록을 불러오지 못했습니다. {query.message}</p>
      <button type="button" className="button button--ghost" onClick={() => setAttempt(value => value + 1)}>다시 시도</button>
    </div>}
    {data && (data.items.length > 0
      ? <PcRows mode={mode} items={data.items} />
      : <div className="pc-directory__notice">
        <strong>{page === 0 ? '아직 저장한 PC가 없습니다.' : '이 페이지에 PC가 없습니다.'}</strong>
        <p>{page > 0 ? '이전 페이지로 이동해 주세요.' : upgrade
          ? '‘새 PC로 시작’을 누르고 지금 쓰는 부품을 입력하세요.'
          : 'Windows에서 부품을 불러오거나 모델명을 직접 입력할 수 있습니다.'}</p>
      </div>)}
    {paginate ? (
      <nav className="pc-directory__pager" aria-label="PC 목록 페이지">
        <button type="button" className="button button--ghost" disabled={page === 0}
          onClick={() => onPageChange(page - 1)}>{upgrade ? '이전' : '이전 페이지'}</button>
        <span role="status">{page + 1}페이지{data && ` · 전체 ${data.totalPages}페이지 · PC ${data.totalElements}대`}</span>
        <button type="button" className="button button--ghost" disabled={!data || page + 1 >= data.totalPages}
          onClick={() => onPageChange(page + 1)}>{upgrade ? '다음' : '다음 페이지'}</button>
      </nav>
    ) : data && data.items.length > 0 && (
      <p className="pc-directory__total" role="status">저장된 PC {data.totalElements}대</p>
    )}
  </>
}

export function PcDirectory({ mode }: { mode: DirectoryMode }) {
  const auth = useAuth()
  const upgrade = mode === 'upgrade'
  const [page, setPage] = usePageState(upgrade ? 'upgrade:page' : 'pcs:page', 0, isPageNumber)
  return (
    <div className="pc-directory" data-mode={mode}>
      <header className="page-head pc-directory__header">
        <h1>{upgrade ? '어느 PC를 업그레이드할까요?' : '내 PC'}</h1>
        <a className={`button button--lg ${upgrade ? 'button--ghost' : 'button--primary'}`} href={paths.new()}>
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <path d="M8 2v12M2 8h12" />
          </svg>
          {upgrade ? '새 PC로 시작' : '새 PC 등록'}
        </a>
      </header>
      {auth.status === 'loading' && <p className="pc-directory__notice" role="status">로그인 상태를 확인하는 중…</p>}
      {auth.status === 'signedOut' && <div className="pc-directory__notice">
        <strong>{upgrade ? '로그인하면 저장한 PC로 플랜을 시작할 수 있습니다.' : '저장한 PC를 보려면 로그인하세요.'}</strong>
        <p>{upgrade ? '로그인 없이 시작하려면 ‘새 PC로 시작’을 선택하세요.' : '새 구성은 로그인 없이도 진단할 수 있습니다.'}</p>
        <button type="button" className="button button--ghost" aria-haspopup="dialog" onClick={openLogin}>로그인</button>
      </div>}
      {/* 계정이나 페이지가 바뀌면 이전 목록을 즉시 비운다. */}
      {(auth.status === 'signedIn' || auth.status === 'unavailable') &&
        <DirectoryResults key={`${authKey(auth)}:${page}`} mode={mode} page={page} onPageChange={setPage} />}
    </div>
  )
}
