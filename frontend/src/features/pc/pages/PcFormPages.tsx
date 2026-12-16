import { useEffect, useRef, useState } from 'react'
import { navigate, paths, plannerStepPath } from '../../../lib/router.ts'
import { pageStateStore, pcStateKey } from '../../../lib/pageState.ts'
import { markSignedOut, useAuth } from '../../auth/authStore.ts'
import { clearDraftFor, clearSavedDraftFor, loadDraft, saveDraft } from '../../auth/draftBridge.ts'
import { openLogin } from '../../auth/loginDialog.ts'
import { PcForm } from '../components/PcForm.tsx'
import { pcRepository } from '../pcApi.ts'
import { PcApiError } from '../pcRepository.ts'
import type { PcRequest } from '../types.ts'
import { usePcQuery } from '../usePcQuery.ts'

function useMountedPage() {
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  return mounted
}

// 로그인이 필요하면(401) 작성 내용을 임시 보관하고 로그인 창을 연다. 그 외 오류는 폼에 표시한다.
async function saveOrAskLogin(request: PcRequest, pcId: number | null, save: () => Promise<void>) {
  const origin = window.location.hash
  try {
    await save()
  } catch (error) {
    if (error instanceof PcApiError && error.status === 401) {
      const draftSaved = saveDraft(request, pcId)
      markSignedOut()
      if (!draftSaved) {
        throw new PcApiError(
          '로그인이 필요합니다. 이 브라우저에서 임시 보관을 사용할 수 없어 로그인 후 내용이 사라질 수 있습니다. 내용을 복사해 두고 로그인해 주세요.',
          401, 'UNAUTHORIZED',
        )
      }
      if (window.location.hash === origin) openLogin()
      return
    }
    throw error
  }
}

export function PcNewPage() {
  const mounted = useMountedPage()
  const auth = useAuth()
  // 로그인 왕복 후 돌아오면 새 구성 초안을 폼에 채운다. 자동으로 저장하지는 않는다.
  const [draft, setDraft] = useState(() => {
    const saved = loadDraft()
    return saved !== null && saved.pcId === null ? saved.request : null
  })
  const [formKey, setFormKey] = useState(0)
  const reset = () => {
    clearDraftFor(null)
    pageStateStore().clearPrefix(pcStateKey(null))
    setDraft(null)
    setFormKey((key) => key + 1)
    navigate(plannerStepPath(window.location.hash, 1))
  }

  return (
    <PcForm
      key={formKey}
      initial={draft ?? { name: '', parts: [] }}
      submitLabel="내 PC에 저장"
      visual
      fromLogin={draft !== null}
      head={<>
        <h1>현재 PC 구성</h1>
        <p className="muted">{auth.status === 'signedOut'
          ? '알고 있는 부품만 입력해도 로그인 없이 진단할 수 있습니다.'
          : '사용 중인 부품을 검색하거나 모델명을 직접 입력하세요.'}</p>
      </>}
      onReset={() => {
        if (window.confirm('작성 중인 구성을 초기화할까요? 계정에 저장된 PC는 삭제되지 않습니다.')) reset()
      }}
      onCancel={() => navigate(paths.list())}
      onSubmit={(request) => saveOrAskLogin(request, null, async () => {
        const cache = pageStateStore()
        const snapshot = cache.capturePrefix(pcStateKey(null))
        const pc = await pcRepository.create(request)
        clearSavedDraftFor(null, request)
        cache.clearPrefixIfUnchanged(pcStateKey(null), snapshot)
        // 서버 저장은 계속될 수 있지만, 이미 떠난 화면의 응답으로 현재 화면을 바꾸지 않는다.
        if (mounted.current) navigate(paths.detail(pc.id))
      })}
    />
  )
}

export function PcEditPage({ id }: { id: number }) {
  const mounted = useMountedPage()
  const [attempt, setAttempt] = useState(0)
  const query = usePcQuery(() => pcRepository.get(id), attempt)
  // 수정 중 세션이 끝나 로그인을 다녀왔다면 같은 PC의 초안을 채운다.
  const [draft, setDraft] = useState(() => {
    const saved = loadDraft()
    return saved !== null && saved.pcId === id ? saved.request : null
  })
  const [formKey, setFormKey] = useState(0)
  const restored = pageStateStore().has(`${pcStateKey(id)}parts`)

  if (query.status === 'loading') {
    return <p className="muted" role="status">PC 구성을 불러오는 중…</p>
  }

  if (query.status === 'error') {
    return (
      <div className="empty">
        <p className="error" role="alert">PC를 불러오지 못했습니다: {query.message}</p>
        {(draft !== null || restored) && <p className="muted">작성 중인 내용은 이 브라우저 탭에 보관되어 있습니다.</p>}
        <div className="actions">
          <a className="button button--ghost" href={paths.list()}>목록으로</a>
          <button type="button" className="button button--primary" onClick={() => setAttempt((current) => current + 1)}>다시 시도</button>
          {draft !== null && <button type="button" className="button button--ghost" aria-haspopup="dialog" onClick={openLogin}>로그인하기</button>}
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

  return (
    <PcForm
      key={formKey}
      initial={draft ?? pc}
      pcId={pc.id}
      submitLabel="변경 사항 저장"
      visual
      fromLogin={draft !== null}
      onReset={() => {
        if (!window.confirm('작성 중인 변경을 버리고 저장된 PC 구성으로 되돌릴까요?')) return
        clearDraftFor(id)
        pageStateStore().clearPrefix(pcStateKey(id))
        setDraft(null)
        setFormKey((key) => key + 1)
        navigate(plannerStepPath(window.location.hash, 1))
      }}
      head={<>
        <a href={paths.detail(pc.id)} className="back-link">← {pc.name}</a>
        <h1>PC 수정</h1>
      </>}
      onCancel={() => navigate(paths.detail(pc.id))}
      onSubmit={(request) => saveOrAskLogin(request, pc.id, async () => {
        const cache = pageStateStore()
        const snapshot = cache.capturePrefix(pcStateKey(pc.id))
        await pcRepository.update(pc.id, request)
        clearSavedDraftFor(pc.id, request)
        cache.clearPrefixIfUnchanged(pcStateKey(pc.id), snapshot)
        if (mounted.current) navigate(paths.detail(pc.id))
      })}
    />
  )
}
