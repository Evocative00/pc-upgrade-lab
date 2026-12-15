import { useEffect, useState, type ComponentProps } from 'react'

type PlannerModule = typeof import('./UpgradePlanner.tsx')
type Props = ComponentProps<PlannerModule['UpgradePlanner']>

// 두 진입점에서 플랜을 처음 열 때만 성능표와 추천 코드를 요청한다.
// 다시 들어오면 로딩 화면 없이 바로 렌더링한다. 사용자의 PC 정보는 보관하지 않는다.
let loadedPlanner: PlannerModule | undefined

export function DeferredPlanner(props: Props) {
  const [planner, setPlanner] = useState<PlannerModule | 'loading' | 'error'>(() => loadedPlanner ?? 'loading')
  useEffect(() => {
    if (planner !== 'loading') return
    let active = true
    import('./UpgradePlanner.tsx').then(module => {
      loadedPlanner = module
      if (active) setPlanner(module)
    }, () => {
      if (active) setPlanner('error')
    })
    return () => { active = false }
  }, [planner])

  if (typeof planner === 'object') return <planner.UpgradePlanner {...props} />
  return <div className="planner-main">
    {planner === 'loading'
      ? <p className="muted" role="status">업그레이드 플랜을 불러오는 중…</p>
      : <>
          <p className="error" role="alert">업그레이드 플랜을 불러오지 못했습니다.</p>
          <button type="button" className="button" onClick={() => setPlanner('loading')}>다시 시도</button>
        </>}
    {props.choosePcHref
      ? <a className="planner-back" href={props.choosePcHref}>← 다른 PC 선택</a>
      : <button type="button" className="button button--ghost" onClick={props.onBackToPc}>내 PC 수정</button>}
  </div>
}
