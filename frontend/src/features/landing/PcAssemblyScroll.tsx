import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type RefObject } from 'react'
import {
  advanceProgress, assembleSequence, clampProgress, desktopFramePlan, frameAtProgress,
  parseAnimationManifest, playbackDuration, playbackPosition, type AnimationManifest, type DesktopFramePlan,
} from './landingAnimation.ts'
import { createAssemblyFrames } from './assemblyFrames.ts'
import { assemblyStepAt, assemblyStills, heroCopyAt, heroEnd } from './landingContent.ts'
import './pc-assembly-scroll.css'

const assetBase = '/pc-assembly/'
export type AssemblyCopyProps = {
  // 0–120(조립 완료 100). 모션 감소 정지 화면에서는 마지막 문구만 보인다.
  percent: number
  playbackState?: 'idle' | 'playing' | 'paused'
  scrollAssembly?: (toStart: boolean) => void
}

type Props = {
  scrollRoot: RefObject<HTMLDivElement | null>
  Copy: ComponentType<AssemblyCopyProps>
}

// 고정 무대가 머무는 동안의 스크롤 비율(0–1). 조립은 그중 앞 100/120을 쓴다.
function stageFraction(root: HTMLElement, section: HTMLElement, stage: HTMLElement) {
  const rootRect = root.getBoundingClientRect(), sectionRect = section.getBoundingClientRect()
  return clampProgress((rootRect.top - sectionRect.top) / Math.max(1, sectionRect.height - stage.clientHeight))
}

export function PcAssemblyScroll({ scrollRoot, Copy }: Props) {
  const sectionRef = useRef<HTMLElement>(null), stageRef = useRef<HTMLDivElement>(null), canvasRef = useRef<HTMLCanvasElement>(null)
  const [manifest, setManifest] = useState<AnimationManifest | null>(null)
  const [renderPlan, setRenderPlan] = useState<DesktopFramePlan | null>(null)
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [motionOptIn, setMotionOptIn] = useState(false)
  const [percent, setPercent] = useState(0)
  const [playbackState, setPlaybackState] = useState<AssemblyCopyProps['playbackState']>('idle')
  const [unavailableStills, setUnavailableStills] = useState<string[]>([])
  const motionPaused = reduced && !motionOptIn

  const playback = useRef<{ from: number; to: 0 | 1; started: number } | null>(null)
  const pausedTarget = useRef<0 | 1 | null>(null)
  const animate = useRef<((toStart: boolean) => void) | null>(null)
  const seek = useRef<((position: number) => void) | null>(null)
  const slider = useRef<HTMLInputElement>(null)
  function scrollAssembly(toStart: boolean) {
    animate.current?.(toStart)
  }

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${assetBase}manifest.json`, { signal: controller.signal, cache: 'no-cache' }).then(response => response.ok ? response.json() : null)
      .then(value => { if (!controller.signal.aborted) setManifest(parseAnimationManifest(value)) }).catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => {
      playback.current = null
      pausedTarget.current = null
      setPlaybackState('idle')
      setReduced(preference.matches)
      setMotionOptIn(false)
    }
    preference.addEventListener('change', change)
    return () => preference.removeEventListener('change', change)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !manifest) return
    const specification = manifest.variants.desktop
    const resize = () => {
      const rectangle = canvas.getBoundingClientRect()
      const next = desktopFramePlan(rectangle.width, rectangle.height, window.devicePixelRatio || 1, specification.width, specification.height)
      setRenderPlan(previous => previous && previous.width === next.width && previous.height === next.height
        && previous.pixelRatio === next.pixelRatio && previous.nearbyLimit === next.nearbyLimit && previous.anchorLimit === next.anchorLimit ? previous : next)
    }
    let density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    const densityChange = () => {
      density.removeEventListener('change', densityChange)
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      density.addEventListener('change', densityChange); resize()
    }
    density.addEventListener('change', densityChange)
    const observer = new ResizeObserver(resize); observer.observe(canvas)
    window.addEventListener('resize', resize); resize()
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); density.removeEventListener('change', densityChange) }
  }, [manifest, motionPaused])

  useEffect(() => {
    const root = scrollRoot.current, section = sectionRef.current, stage = stageRef.current, canvas = canvasRef.current
    if (!root || !section || !stage || !canvas || motionPaused) return
    const context = canvas.getContext('2d', { alpha: false })
    const sequence = manifest ? assembleSequence(manifest.frames) : []
    const count = sequence.length
    let visible = false, disposed = false, raf = 0, lastTime = 0
    let progress = 0, previous = -1, desired = 0, direction = 1
    let quality = '', renderedPercent = -1
    const active = () => visible && !document.hidden && !disposed
    const wake = () => {
      if (!raf && active()) raf = requestAnimationFrame(tick)
    }
    const store = manifest && renderPlan && context ? createAssemblyFrames(manifest, sequence, renderPlan, wake) : null
    const measure = () => stageFraction(root, section, stage)
    const stop = () => {
      if (!playback.current && pausedTarget.current === null) return
      playback.current = null
      pausedTarget.current = null
      setPlaybackState('idle')
    }
    const moveTo = (position: number) => {
      const bounds = section.getBoundingClientRect()
      const distance = bounds.height - stage.clientHeight
      root.scrollBy({ top: bounds.top - root.getBoundingClientRect().top + position * distance, behavior: 'instant' })
    }
    seek.current = position => {
      stop()
      progress = position / 100
      moveTo(position === 100 ? 1 : position / heroEnd)
      wake()
    }
    animate.current = (toStart: boolean) => {
      if (playback.current) {
        pausedTarget.current = playback.current.to
        playback.current = null
        setPlaybackState('paused')
        wake()
        return
      }
      const to = pausedTarget.current ?? (toStart ? 0 : 1)
      pausedTarget.current = null
      // 되감기는 완료 안내 구간을 건너뛰어 첫 입력부터 바로 움직인다.
      const from = to === 0 ? Math.min(measure(), 100 / heroEnd) : measure()
      playback.current = { from, to, started: performance.now() }
      setPlaybackState('playing')
      wake()
    }
    const interrupt = (event: PointerEvent | KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('.hero-copy__scroll') &&
        (!('key' in event) || event.key === 'Enter' || event.key === ' ')) return
      stop()
    }

    const draw = (timestamp: number) => {
      // 버튼 재생과 수동 스크롤이 같은 시계를 쓴다. 휠·키보드·포인터 입력 시 즉시 재생을 멈춘다.
      const play = playback.current
      let fraction: number
      if (play) {
        const ratio = playbackPosition(timestamp - play.started, playbackDuration(play.from, play.to))
        fraction = play.from + (play.to - play.from) * ratio
        moveTo(fraction)
        if (ratio === 1) stop()
      } else fraction = measure()
      const target = clampProgress(fraction * heroEnd / 100)
      // 조작부는 목표 위치를 따라간다. 프레임 로딩이 늦어도 연속 방향키 입력이 되돌아가지 않는다.
      const position = Math.round(target * 100)
      if (slider.current && slider.current.valueAsNumber !== position) slider.current.valueAsNumber = position
      const elapsed = lastTime ? timestamp - lastTime : 1000 / 60
      lastTime = timestamp
      progress = play ? target : advanceProgress(progress, target, elapsed)
      const next = frameAtProgress(progress, count)
      if (next !== desired) direction = next > desired ? 1 : -1
      desired = next
      const targetFrame = frameAtProgress(target, count)
      const stopped = !play && desired === targetFrame
      const selected = store?.select(desired, targetFrame, previous, direction, stopped)
      if (selected && context && (previous !== selected.frame || quality !== selected.quality)) {
        const { bitmap, frame } = selected
        const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height)
        const width = Math.round(bitmap.width * scale), height = Math.round(bitmap.height * scale)
        context.imageSmoothingQuality = selected.quality === 'motion' ? 'medium' : 'high'
        context.drawImage(bitmap, Math.round((canvas.width - width) / 2), Math.round((canvas.height - height) / 2), width, height)
        previous = frame
        quality = selected.quality
        stage.dataset.frame = String(frame)
        stage.dataset.quality = quality
        stage.dataset.ready = 'true'
      }
      if (store) {
        stage.dataset.targetFrame = String(targetFrame)
        stage.dataset.decodedCacheCount = String(store.count)
        stage.dataset.decodedCacheBytes = String(store.bytes)
      }
      const endpoint = previous === 0 ? 'intro' : previous === count - 1 ? 'finished' : 'motion'
      if (stage.dataset.endpoint !== endpoint) stage.dataset.endpoint = endpoint
      // 로딩 중에는 정지 컷을 유지하고, 준비되면 실제 표시된 장면에 맞춰 진행률을 갱신한다.
      const displayed = previous >= 0 && count > 1 ? previous / (count - 1) : progress
      const percent = displayed === 1 ? Math.max(100, Math.round(fraction * heroEnd * 10) / 10) : Math.round(displayed * 100)
      if (percent !== renderedPercent) {
        renderedPercent = percent
        setPercent(percent)
      }
      if (playback.current || progress !== target) wake()
    }

    function tick(timestamp: number) {
      raf = 0
      if (!active()) return
      draw(timestamp)
      if (!raf) lastTime = 0
    }
    const resume = () => {
      progress = clampProgress(measure() * heroEnd / 100)
      lastTime = 0
      previous = -1
      quality = ''
      wake()
    }
    const pause = () => {
      // 해상도나 manifest가 갱신될 때 기존 재생 시계는 새 렌더러에 넘긴다.
      if (!disposed) stop()
      cancelAnimationFrame(raf)
      raf = 0
      store?.clear()
      stage.dataset.decodedCacheCount = '0'
      stage.dataset.decodedCacheBytes = '0'
    }
    const onVisibility = () => { if (document.hidden) pause(); else if (visible) resume() }
    const onResize = () => {
      if (!manifest || !renderPlan) return
      const { width, height } = manifest.variants.desktop
      const rect = canvas.getBoundingClientRect()
      const plan = desktopFramePlan(rect.width, rect.height, window.devicePixelRatio, width, height)
      if (canvas.width === plan.canvasWidth && canvas.height === plan.canvasHeight) return
      canvas.width = plan.canvasWidth
      canvas.height = plan.canvasHeight
      if (context) {
        context.fillStyle = '#0e0e0e'
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      stage.dataset.ready = 'false'
      stage.dataset.decodedFrameWidth = String(plan.motionWidth)
      stage.dataset.decodedFrameHeight = String(plan.motionHeight)
      previous = -1
      wake()
    }
    const observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting)
      if (visible) resume()
      else pause()
    }, { root })
    const resize = new ResizeObserver(onResize)
    resize.observe(canvas)
    observer.observe(section)
    root.addEventListener('scroll', wake, { passive: true })
    root.addEventListener('wheel', stop, { passive: true })
    root.addEventListener('pointerdown', interrupt, { passive: true })
    window.addEventListener('keydown', interrupt)
    document.addEventListener('visibilitychange', onVisibility)
    onResize()
    return () => {
      disposed = true
      animate.current = null
      seek.current = null
      pause()
      observer.disconnect()
      resize.disconnect()
      root.removeEventListener('scroll', wake)
      root.removeEventListener('wheel', stop)
      root.removeEventListener('pointerdown', interrupt)
      window.removeEventListener('keydown', interrupt)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [manifest, motionPaused, renderPlan, scrollRoot])

  const motionToggle = reduced && (
    <button className="assembly-motion-toggle" type="button" onClick={() => {
      playback.current = null
      pausedTarget.current = null
      setPlaybackState('idle')
      setMotionOptIn(value => !value)
    }}>
      {motionOptIn ? '정지 장면으로 보기' : '조립 애니메이션 보기'}
    </button>
  )

  const step = assemblyStepAt(Math.min(1, percent / 100))
  const renderStill = (index: number, active: boolean, priority: 'high' | 'low') => {
    const cut = assemblyStills[index]
    const hd = cut.hdImage && !unavailableStills.includes(cut.hdImage) ? cut.hdImage : null
    return <img className={`assembly-frame__cut${active ? ' is-active' : ''}`} data-cut={cut.endpoint} key={cut.image}
      src={hd ?? cut.image} alt={active ? cut.alt : ''} fetchPriority={priority}
      onError={hd ? () => setUnavailableStills(previous => [...previous, hd]) : undefined} />
  }

  return (
    <>
      {motionPaused ? (
        <section className="assembly-scroll assembly-scroll--still" ref={sectionRef}>
          <div className="assembly-stage">
            <div className="assembly-copy">
              <Copy percent={heroEnd} />
              {motionToggle}
            </div>
            <div className="assembly-frame">{renderStill(2, true, 'high')}</div>
          </div>
        </section>
      ) : (
        <section className="assembly-scroll" ref={sectionRef}>
          <div className="assembly-stage" ref={stageRef} data-ready="false"
            style={{ '--assembly-power': Number(heroCopyAt(percent).phase === 'power') } as CSSProperties}>
            <div className="assembly-copy">
              <Copy percent={percent} playbackState={playbackState} scrollAssembly={scrollAssembly} />
              {motionToggle}
            </div>
            <div className="assembly-frame">
              {assemblyStills.map((_, index) => renderStill(index, index === step, index === 0 ? 'high' : 'low'))}
              <canvas ref={canvasRef} aria-hidden="true" />
            </div>
            <label className="assembly-seek">
              <span>분해</span>
              <input type="range" ref={slider} min="0" max="100" defaultValue="0" aria-label="조립 진행률(%)"
                onChange={event => seek.current?.(event.currentTarget.valueAsNumber)} />
              <span>조립</span>
            </label>
          </div>
        </section>
      )}
    </>
  )
}
