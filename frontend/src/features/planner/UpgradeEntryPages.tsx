import { useState } from 'react'
import { PcDirectory } from '../pc/components/PcDirectory.tsx'
import { pcRepository } from '../pc/pcApi.ts'
import { usePcQuery } from '../pc/usePcQuery.ts'
import { navigate, paths } from '../../lib/router.ts'
import { pcStateKey } from '../../lib/pageState.ts'
import { DeferredPlanner } from './DeferredPlanner.tsx'
import './planner.css'

export function UpgradeEntryPage() {
  return <PcDirectory mode="upgrade" />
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

  return <DeferredPlanner stateKey={pcStateKey(id)} pcName={query.data.name} parts={query.data.parts}
    choosePcHref={paths.upgrade()} onBackToPc={() => navigate(paths.edit(id))} />
}

export function UpgradeSavedPcPage({ id }: { id: number }) {
  const [attempt, setAttempt] = useState(0)
  return <div className="planner-page">
    <SavedPcPlanner key={attempt} id={id} onRetry={() => setAttempt((current) => current + 1)} />
  </div>
}
