import { useRef, useState } from 'react'
import { renderUrl } from '../catalog/productRenders.ts'
import { PlanDialog } from './PlanDialog.tsx'
import { photoLicenses, productMedia, type ProductPhoto } from './productMedia.ts'
import { productVisual } from './productVisual.ts'
import type { PricedProduct, UpgradePartKind } from './upgradeRecommendation.ts'
import './plan-product-visual.css'

const paths = {
  rotate: 'M19.5 8.6C18 7.5 15 7 12 7 6 7 2 9.2 2 12s4 5 10 5 10-2.2 10-5q0-1.8-2.5-3.4ZM17 5h3v4h-4',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  external: 'M14 4h6v6m0-6L10 14m-1-9H4v15h15v-5',
}

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

function Turntable({ frames, back }: { frames: string[]; back: boolean }) {
  const [frame, setFrame] = useState(back ? frames.length / 2 : 0)
  const drag = useRef({ x: 0, frame: 0 })
  const rotate = (index: number) => setFrame((index % frames.length + frames.length) % frames.length)

  return <>
    <div className="product-zoom product-turntable" onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return
      drag.current = { x: event.clientX, frame }
      event.currentTarget.setPointerCapture(event.pointerId)
    }} onPointerMove={event => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
      const change = (event.clientX - drag.current.x) * frames.length / event.currentTarget.clientWidth
      rotate(drag.current.frame + Math.round(change))
    }}>
      {/* 확대 창에서만 회전 프레임을 미리 로드해 드래그 중 이미지를 다시 요청하지 않는다. */}
      {frames.map((url, index) => <img key={url} src={url} hidden={frame !== index} draggable={false}
        alt="PULSE 시리즈 그래픽카드 참고 외형" />)}
    </div>
    <div className="product-zoom-controls">
      <button type="button" aria-label="왼쪽으로 회전" onClick={() => rotate(frame - 1)}><Icon name="left" /></button>
      <input type="range" min={0} max={frames.length - 1} value={frame} onChange={e => setFrame(e.target.valueAsNumber)}
        aria-label="제품 회전 각도" aria-valuetext={`${frame * 360 / frames.length}도`} />
      <button type="button" aria-label="오른쪽으로 회전" onClick={() => rotate(frame + 1)}><Icon name="right" /></button>
    </div>
  </>
}

function PhotoCredit({ photo }: { photo: ProductPhoto }) {
  return <p className="product-credit">
    <a href={photo.source} target="_blank" rel="noopener noreferrer">Photo: {photo.author}</a>
    {' · '}<a href={photoLicenses[photo.license]} target="_blank" rel="noopener noreferrer">{photo.license}</a>
    {' · '}{photo.changes}
  </p>
}

function Preview({ kind, product }: { kind: UpgradePartKind; product: PricedProduct }) {
  const visual = productVisual(kind, product.name)
  const media = productMedia(kind, product)
  const [mode, setMode] = useState<'image' | 'model' | 'failed'>('image')
  const [back, setBack] = useState(false)
  const [open, setOpen] = useState(false)
  const image = media?.photo ? `/planner-products/photos/${media.photo.file}`
    : media?.render ? renderUrl(media) : undefined
  const imageLabel = media?.photo ? '실물 사진' : 'AI 렌더'
  const hasImage = !!image && mode !== 'failed'
  const showingImage = hasImage && mode === 'image'
  const photo = showingImage ? media?.photo : undefined
  const frames = showingImage ? undefined : visual.frames
  const flip = () => setBack(!back)
  const zoom = () => setOpen(true)
  const next = back ? '앞면' : '뒷면'
  const alt = showingImage ? `${product.name} ${imageLabel}` : `${visual.label} 참고 외형 ${back ? '뒷면' : '앞면'}`
  const src = showingImage ? image : back ? visual.back : visual.front
  const zoomLabel = showingImage ? (photo ? '사진 확대' : '렌더 확대') : (frames ? '360도 회전 보기' : '외형 확대')
  const imageError = () => {
    setOpen(false)
    setMode('failed')
  }

  return <>
    <button type="button" className={showingImage ? 'product-image is-still' : 'product-image'} onClick={zoom}
      aria-label={`${alt} ${frames ? '360도 둘러보기' : '크게 보기'}`} aria-haspopup="dialog">
      <img key={src} src={src} alt={alt} draggable={false} onError={showingImage ? imageError : undefined}
        style={photo?.silhouette ? { clipPath: photo.silhouette } : undefined} />
    </button>
    <div className="product-caption">
      {hasImage ? <div className="product-modes" role="group" aria-label="제품 보기 방식">
        <button type="button" aria-pressed={showingImage} onClick={() => setMode('image')}>{imageLabel}</button>
        <button type="button" aria-pressed={!showingImage} onClick={() => setMode('model')}>참고 3D</button>
      </div> : <span>{visual.label} 참고 외형</span>}
      <div className="product-view-controls">
        {media && (showingImage || !hasImage) && <a href={media.manufacturerUrl} target="_blank" rel="noopener noreferrer"
          aria-label={`${product.name} 제조사 페이지 열기`}>제조사<Icon name="external" /></a>}
        {!showingImage && <button type="button" onClick={flip}><Icon name="rotate" />{next}</button>}
        <button type="button" onClick={zoom} aria-label={zoomLabel}
          aria-haspopup="dialog">{frames && '360°'}<Icon name="expand" /></button>
      </div>
    </div>
    {open && <PlanDialog title={showingImage ? product.name : `${visual.label} 외형`} className="product-dialog"
      onClose={() => setOpen(false)}>
      {frames ? <Turntable frames={frames} back={back} /> : <>
        <div className="product-zoom"><img src={src} alt={alt} onError={showingImage ? imageError : undefined} /></div>
        {!showingImage && <div className="product-zoom-controls">
          <button type="button" onClick={flip}><Icon name="rotate" />{next} 보기</button>
        </div>}
      </>}
      {photo ? <PhotoCredit photo={photo} />
        : showingImage ? <p>제품 외형을 참고해 AI로 만든 이미지입니다. 세부 디자인은 실물과 다를 수 있어요.</p>
        : <p>{frames && '좌우로 드래그해 360° 회전할 수 있어요. '}참고 외형으로 실제 제품과 다를 수 있어요.</p>}
    </PlanDialog>}
  </>
}

export function PlanProductVisual({ kind, product }: { kind?: UpgradePartKind; product?: PricedProduct }) {
  return <div className="plan-product-visual">
    {kind && product
      ? <Preview key={`${kind}-${product.id}-${product.catalogIdentity?.canonicalId}`} kind={kind} product={product} />
      : <>
        <img className="product-pc" src="/planner-products/pc.svg" alt="" />
        <div className="product-caption">현재 구성 참고 이미지</div>
      </>}
  </div>
}
