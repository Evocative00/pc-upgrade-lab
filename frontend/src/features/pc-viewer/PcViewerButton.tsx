import { useEffect, useRef, useState } from 'react'
import { useCatalogDetails, type DetailEntry } from '../builder/useCatalogDetails.ts'
import type { PartInput } from '../pc-scan/types.ts'
import { partIcons } from '../pc/partIcons.ts'
import { catalogModelClient } from '../catalog/catalogModelClient.ts'
import type { CatalogModel } from '../catalog/catalogTypes.ts'
import { previews, type PreviewKey } from './catalogDesigns.ts'
import type { ViewerControls } from './renderer.ts'
import { loadViewer } from './viewerAssets.ts'
import {
  assemblyLimit, availableParts, previewItem, showFanControl, viewerItems,
  type ViewItem, type ViewPart, type ViewSource, type ViewState,
} from './viewerModel.ts'
import './viewer.css'

type Props = { parts: PartInput[]; entries?: Record<string, DetailEntry> }

const icons = {
  cube: 'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5M12 12v10',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  reset: 'M3 10a9 9 0 1 1 1.6 7M3 4v6h6',
  back: 'M20 12H4m7-7-7 7 7 7',
  glass: 'M5 3h14v18H5z M9 12l5-5m-4 9 5-5',
  split: 'M3 6l9-4 9 4-9 4zM3 12l9 4 9-4M3 18l9 4 9-4',
  ...partIcons,
}

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name]} />
  </svg>
}

export function PcViewerButton(props: Props) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  return <>
    <button type="button" className="pc3-open" aria-haspopup="dialog" ref={opener} onClick={() => setOpen(true)}>
      <Icon name="cube" />3D 보기
    </button>
    {open && <ViewerDialog {...props} close={() => {
      setOpen(false)
      requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }))
    }} />}
  </>
}

const initialView: ViewState = { focus: null, mode: 'assembled', glass: false }

function useBoardModel(id?: string | null) {
  const [model, setModel] = useState<CatalogModel>()
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    catalogModelClient.get(id, controller.signal).then(detail => {
      if (!controller.signal.aborted) setModel(detail.model)
    }, () => { /* 모델 조회가 실패해도 공통 외형으로 계속 탐색한다. */ })
    return () => controller.abort()
  }, [id])
  return model?.id === id ? model : undefined
}

function ViewerDialog({ parts, entries, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const available = availableParts(parts)
  const [source, setSource] = useState<ViewSource>(available.length ? 'user' : 'pop')
  const [preview, setPreview] = useState<PreviewKey>()
  const [requested, setView] = useState(initialView)
  const [attempt, setAttempt] = useState(0)
  const ids = entries || source !== 'user' ? [] : available.flatMap(part =>
    part.matchStatus === 'MATCHED' && part.catalogProductId && ['GPU', 'PSU', 'STORAGE', 'CASE', 'MOTHERBOARD'].includes(part.type)
      ? [part.catalogProductId] : [])
  const lookup = useCatalogDetails(ids)
  const board = available.find(part => part.type === 'MOTHERBOARD')
  const model = useBoardModel(source === 'user' && board?.recognitionLevel === 'MODEL' &&
    board.matchStatus === 'UNMATCHED' && !board.catalogProductId ? board.catalogModelId : undefined)
  const partsInScene = viewerItems(parts, entries ?? lookup.entries, source, model)
  const items = partsInScene.map(item => preview && item.type === requested.focus ? previewItem(item, preview) : item)
  const active = items.find(item => item.type === requested.focus)
  const limit = assemblyLimit(partsInScene)
  const view: ViewState = { ...requested, focus: active?.type ?? null, mode: limit ? 'exploded' : requested.mode }
  function focus(part: ViewPart | null) {
    setPreview(undefined)
    setView(prev => ({ ...prev, focus: part }))
  }

  useEffect(() => {
    const element = dialog.current!
    const overflow = document.body.style.overflow
    element.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = overflow
    }
  }, [])

  return <dialog className="pc3" ref={dialog} aria-label="PC 3D 보기" onCancel={event => { event.preventDefault(); close() }}>
    <div className="pc3-top">
      <Icon name="cube" /><h2>PC 3D 보기</h2>
      <select aria-label="표시할 구성" value={source} onChange={event => {
        const next = event.target.value as ViewSource
        setSource(next)
        setPreview(undefined)
        if (next === 'user' && view.focus && !available.some(part => part.type === view.focus)) focus(null)
      }}>
        {!!available.length && <option value="user">내 구성</option>}
        <option value="pop">ATX · Pop Air</option>
        <option value="ap201">Micro-ATX · AP201</option>
        <option value="nr200">Mini-ITX · NR200</option>
        <option value="ventus">예시 PC · RTX 5060</option>
        <option value="pulse">예시 PC · RX 9060 XT</option>
      </select>
      <button type="button" className="pc3-close" aria-label="3D 보기 닫기" onClick={close}><Icon name="close" /></button>
    </div>
    <div className="pc3-main">
      <ViewerStage key={attempt} items={items} view={view} setView={setView} active={active}
        original={partsInScene.find(item => item.type === view.focus)} onPreview={setPreview} limit={limit}
        retry={() => setAttempt(attempt + 1)} onPick={focus} />
      <div className="pc3-parts">
        <h3>부품별 보기</h3>
        <div className="pc3-list">
          {items.map(item => <button key={item.type} type="button" aria-pressed={item.type === view.focus}
            onClick={() => focus(view.focus === item.type ? null : item.type)}>
            <Icon name={item.type} />
            <div>
              <strong>{item.label}{item.count > 1 && ' × ' + item.count}</strong>
              <small title={item.name}>{item.name}</small>
            </div>
            {item.badge && <em>{item.badge}</em>}
            {item.contextOnly && <em>예시</em>}
          </button>)}
        </div>
        <p>{source === 'user' ? '표시가 없는 부품은 공통 외형입니다.' : '예시 PC는 내 구성에 반영되지 않습니다.'}
          {' '}배선과 장착 위치는 실제와 다를 수 있습니다. 장착 여부는 호환성 검사에서 확인하세요.</p>
      </div>
    </div>
  </dialog>
}

type StageProps = {
  items: ViewItem[]
  view: ViewState
  setView: (view: ViewState) => void
  active?: ViewItem
  original?: ViewItem
  limit?: string
  onPreview: (key?: PreviewKey) => void
  retry: () => void
  onPick: (part: ViewPart | null) => void
}

function ViewerStage({ items, view, setView, active, original, onPreview, limit, retry, onPick }: StageProps) {
  const options = (Object.keys(previews) as PreviewKey[]).filter(key => previews[key].type === active?.type)
  const host = useRef<HTMLDivElement>(null)
  const controls = useRef<ViewerControls | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const pick = useRef(onPick)
  useEffect(() => { pick.current = onPick }, [onPick])
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    function fail() {
      if (signal.aborted) return
      setStatus('error')
      controller.abort()
      controls.current?.dispose()
      controls.current = null
    }
    loadViewer(signal).then(async ({ openViewer, bytes }) => {
      if (signal.aborted) return
      const viewer = await openViewer(host.current!, bytes, signal, part => pick.current(part), fail)
      if (signal.aborted) return viewer.dispose()
      controls.current = viewer
      setStatus('ready')
    }).catch(fail)
    return () => {
      controller.abort()
      controls.current?.dispose()
      controls.current = null
    }
  }, [])
  useEffect(() => {
    if (status === 'ready') controls.current?.update(items, view)
  }, [items, view, status])

  return <div className="pc3-stage">
    <div className="pc3-host" ref={host} />
    {status !== 'ready' ? <div className="pc3-status" role="status">
      {status === 'loading' ? '3D 모델을 불러오는 중…' : <>
        <strong>3D 화면을 열 수 없습니다</strong>
        네트워크 연결과 브라우저의 그래픽 가속 설정을 확인하세요.
        <button type="button" onClick={retry}>다시 시도</button>
      </>}
    </div> : <>
      <div className="pc3-toolbar">
        {active ? <button type="button" onClick={() => onPick(null)}><Icon name="back" />전체 보기</button> :
          (['assembled', 'exploded'] as const).map(mode => <button type="button" key={mode}
            disabled={!!limit && mode === 'assembled'}
            aria-pressed={view.mode === mode} onClick={() => setView({ ...view, mode })}>
            <Icon name={mode === 'assembled' ? 'cube' : 'split'} />{mode === 'assembled' ? '조립' : '분해'}
          </button>)}
        {active && options.length > 0 && <label className="pc3-compare">
          외형 비교
          <select aria-label="외형 비교" value={active.design ?? ''}
            onChange={event => onPreview(event.target.value as PreviewKey || undefined)}>
            {!original?.design && <option value="">{original?.name} · 공통 외형</option>}
            {options.map(key => <option key={key} value={key}>
              {previews[key].name}{original?.design === key ? ' · 기본' : ''}
            </option>)}
          </select>
        </label>}
      </div>
      <div className="pc3-options">
        {showFanControl(view, !!active?.design) &&
          <button type="button" aria-pressed={!!view.spin} onClick={() => setView({ ...view, spin: !view.spin })}>
            <Icon name="COOLER" />팬 회전
          </button>}
        {(!active && view.mode === 'assembled' || active?.type === 'CASE') &&
          <button type="button" aria-pressed={view.glass} onClick={() => setView({ ...view, glass: !view.glass })}>
            <Icon name="glass" />{items.some(item => item.type === 'CASE' && item.design) ? '측면 패널' : '측면 유리'}
          </button>}
      </div>
      <div className="pc3-caption" aria-live="polite">
        {active ? <>
          {!options.length && <strong>{active.name}</strong>}
          {active.product ? <>{active.badge === '미리보기' ? '단독 보기에서만 적용' : '사진 기반 재현'} · {active.product.size}
            <a href={active.product.source} target="_blank" rel="noreferrer">제조사 정보 ↗</a></>
            : <>공통 외형 · {active.appearance}</>}
          {active.note && <div>{active.note}</div>}
        </> : limit ?? '드래그로 회전 · 휠로 확대 · 부품을 클릭해 단독 보기'}
      </div>
      <div className="pc3-zoom">
        {([['minus', '-', '축소'], ['reset', 'Home', '시점 초기화'], ['plus', '+', '확대']] as const).map(([icon, key, label]) =>
          <button type="button" key={key} aria-label={label} title={label} onClick={() => controls.current?.command(key)}>
            <Icon name={icon} />
          </button>)}
      </div>
    </>}
  </div>
}
