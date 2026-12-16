import { useState } from 'react'
import { navigate, paths } from '../../../lib/router.ts'
import { pageStateStore, pcStateKey } from '../../../lib/pageState.ts'
import { clearDraftFor } from '../../auth/draftBridge.ts'
import { openLogin } from '../../auth/loginDialog.ts'
import { PartStatusBadge } from '../components/PartStatusBadge.tsx'
import { PART_TYPES } from '../partCategories.ts'
import {
  formatCapacity,
  formatOtherSpecs,
  getPartStatus,
  partsOfType,
} from '../partDraft.ts'
import { pcRepository } from '../pcApi.ts'
import { PcApiError } from '../pcRepository.ts'
import { usePcQuery } from '../usePcQuery.ts'
import { resolveVram } from '../gpuVram.ts'
import { PcViewerButton } from '../../pc-viewer/PcViewerButton.tsx'

// 계정에 저장된 PC 삭제. 작성 중인 구성 초기화(폼)와 다른 동작임을 문구로 구분한다.
function DeletePcButton({ id, name }: { id: number; name: string }) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    if (deleting) return
    if (!window.confirm(`계정에 저장된 PC '${name}'을(를) 삭제할까요?
삭제하면 목록과 상세에서 다시 볼 수 없습니다.`)) return

    setDeleting(true)
    setError(null)
    const cache = pageStateStore()
    const epoch = cache.getEpoch()
    function clearDeletedState() {
      if (cache.getEpoch() !== epoch) return
      clearDraftFor(id)
      cache.clearPrefix(pcStateKey(id))
    }
    try {
      await pcRepository.delete(id)
      clearDeletedState()
      navigate(paths.list())
    } catch (deleteError) {
      if (deleteError instanceof PcApiError && deleteError.status === 404) {
        clearDeletedState()
        window.alert('이미 삭제되었거나 찾을 수 없는 PC입니다. 목록을 새로 불러옵니다.')
        navigate(paths.list())
        return
      }
      if (deleteError instanceof PcApiError && deleteError.status === 401) {
        setDeleting(false)
        openLogin()
        return
      }
      setError(deleteError instanceof Error ? deleteError.message : '삭제 중 알 수 없는 오류가 발생했습니다.')
      setDeleting(false)
    }
  }

  return (
    <>
      <button type="button" className="button button--danger" onClick={handleDelete} disabled={deleting}>
        {deleting ? '삭제 중…' : '저장된 PC 삭제'}
      </button>
      {error !== null && <p role="alert" className="error">{error}</p>}
    </>
  )
}

export function PcDetailPage({ id }: { id: number }) {
  const [attempt, setAttempt] = useState(0)
  const query = usePcQuery(() => pcRepository.get(id), attempt)

  if (query.status === 'loading') {
    return <p className="muted" role="status">PC 구성을 불러오는 중…</p>
  }

  if (query.status === 'error') {
    return (
      <div className="empty">
        <p className="error" role="alert">PC를 불러오지 못했습니다: {query.message}</p>
        <div className="actions">
          <a className="button button--ghost" href={paths.list()}>목록으로</a>
          <button type="button" className="button button--primary" onClick={() => setAttempt((current) => current + 1)}>다시 시도</button>
        </div>
      </div>
    )
  }

  const pc = query.data

  if (pc === null) {
    return (
      <div className="empty">
        <p>PC를 찾을 수 없습니다.</p>
        <a href={paths.list()}>목록으로</a>
      </div>
    )
  }

  const groups = PART_TYPES.map(info => ({ info, parts: partsOfType(pc.parts, info.type) }))
  const missing = groups.filter(group => group.parts.length === 0).map(group => group.info.label)

  return (
    <div className="pc-detail">
      <div className="page-head">
        <div>
          <a href={paths.list()} className="back-link">
            ← 내 PC 목록
          </a>
          <h1>{pc.name}</h1>
        </div>
        <div className="actions">
          <a className="button button--ghost button--lg" href={paths.edit(pc.id)}>
            PC 구성 수정
          </a>
          <a className="button button--primary button--lg" href={paths.upgradePc(pc.id)}>
            이 PC로 업그레이드 →
          </a>
        </div>
      </div>

      <section className="panel">
        <div className="panel__head">
          <h2>부품 구성</h2>
          <PcViewerButton parts={pc.parts} />
        </div>

        {pc.parts.length === 0 ? (
          <p>저장된 부품이 없습니다. ‘PC 구성 수정’에서 부품을 추가하세요.</p>
        ) : (
          <div className="table-wrap">
            <table className="part-table">
              <thead>
                <tr>
                  <th scope="col">부품</th>
                  <th scope="col">모델</th>
                  <th scope="col">수량</th>
                  <th scope="col">입력 상태</th>
                </tr>
              </thead>
              <tbody>
                {groups.map(({ info, parts }) => parts.map((part, index) => {
                  const capacity = formatCapacity(part)
                  const otherSpecs = formatOtherSpecs(part)

                  return (
                    <tr key={`${info.type}-${index}`}>
                      <th scope="row">
                        {parts.length > 1 ? `${info.label} ${index + 1}` : info.label}
                      </th>
                      <td>
                        {part.displayName}
                        {info.capacityUnit !== null && (
                          <span className="muted"> · 1개당 {capacity ?? '용량 미확인'}</span>
                        )}
                        {part.type === 'GPU' && (() => {
                          const vram = resolveVram(part)
                          return <span className="muted"> · VRAM {vram.gib === null ? '미확인' : `${vram.gib}GB`}
                            {vram.source === 'NAME' || vram.source === 'MODEL' ? ' (자동)' : ''}</span>
                        })()}
                        {part.rawName !== null && part.rawName !== part.displayName && (
                          <div className="muted">검출 원문: {part.rawName}</div>
                        )}
                        {otherSpecs.length > 0 && (
                          <div className="muted">{otherSpecs.join(', ')}</div>
                        )}
                      </td>
                      <td>{part.quantity}</td>
                      <td>
                        <PartStatusBadge status={getPartStatus(part)} />
                      </td>
                    </tr>
                  )
                }))}
              </tbody>
            </table>
          </div>
        )}
        {pc.parts.length > 0 && missing.length > 0 && (
          <p className="pc-detail__missing"><span>미입력 부품</span>{missing.join(' · ')}</p>
        )}
      </section>
      <div className="pc-detail__footer">
        {pc.parts.length > 0 && <details>
          <summary>입력 상태 안내</summary>
          <p>카탈로그 연결은 해당 제품을 찾았다는 뜻입니다. 호환성은 PC 구성 화면에서 따로 확인하세요.</p>
          <p>제품이 연결되지 않아도 직접 입력한 이름과 자동 인식한 원문은 저장됩니다.</p>
        </details>}
        <DeletePcButton id={pc.id} name={pc.name} />
      </div>
    </div>
  )
}
