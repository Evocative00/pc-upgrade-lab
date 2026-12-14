import { useCallback, useEffect, useRef, useState } from 'react'
import { bootTimeline, type BootLine } from './bootScript.ts'
import { assemblyStills, compactLandingQuery } from './landingContent.ts'
import './boot.css'

type Props = {
  // Enter·클릭·SKIP·연출 종료 중 먼저 일어난 한 번만 호출된다.
  onDone: () => void
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// 첫 진입 때 cmd처럼 서비스 소개를 출력한 뒤 랜딩으로 넘어가는 화면.
export function BootScreen({ onDone }: Props) {
  const [reduced] = useState(reducedMotion)
  const [compact] = useState(() => window.matchMedia(compactLandingQuery).matches)
  const [lines, setLines] = useState<BootLine[]>([])
  const finished = useRef(false)
  const onDoneRef = useRef(onDone)

  useEffect(() => {
    onDoneRef.current = onDone
  }, [onDone])

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    onDoneRef.current()
  }, [])

  useEffect(() => {
    // 모바일 랜딩에는 조립 장면이 없으므로 시작 화면에서도 이미지를 요청하지 않는다.
    if (compact) return
    const firstCut = assemblyStills[reduced ? 2 : 0]
    const image = new Image()
    image.src = firstCut.hdImage ?? firstCut.image
  }, [compact, reduced])

  // 정지 화면을 쓰는 경우에는 시작 연출 없이 바로 진입한다.
  useEffect(() => {
    if (compact || reduced) {
      finish()
      return
    }
    const { frames, finishDelay } = bootTimeline()
    const timers: number[] = []
    let at = 0
    for (const frame of frames) {
      at += frame.delay
      timers.push(window.setTimeout(() => setLines(frame.lines), at))
    }
    timers.push(window.setTimeout(finish, at + finishDelay))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [compact, reduced, finish])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finish])

  if (compact || reduced) return null

  return (
    <div className="boot" onClick={finish}>
      <button className="boot__skip" type="button" onClick={finish} aria-label="시작 화면 건너뛰기">[SKIP]</button>
      <main className="boot__log">
        <h1 className="visually-hidden">PC 업그레이드 실험실 시작 화면</h1>
        {lines.map((item, index) => (
          <div className="boot__line" key={index} aria-hidden="true">
            {item.tag !== '' && <span className="boot__tag">{item.tag}</span>}
            {item.text}
            {item.fill !== '' && <span>{item.fill}</span>}
            {item.empty !== '' && <span className="boot__bar-empty">{item.empty}</span>}
            {item.post}
            {index === lines.length - 1 && <span className="boot__cursor" />}
          </div>
        ))}
      </main>
    </div>
  )
}
