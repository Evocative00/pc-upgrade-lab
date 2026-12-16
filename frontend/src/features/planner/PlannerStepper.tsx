export type StepNumber = 1 | 2 | 3 | 4

/**
 * 업그레이드 진행 단계 표시. 지금 단계가 아닌 단계는 눌러서 바로 이동한다.
 * 진단·추천 플랜은 예산·목적을 다 고른 뒤에만 열 수 있다(canGo).
 */
export function PlannerStepper({ current, canGo, onGo, choosePcHref, budgetOnly }: {
  current: StepNumber
  canGo: (step: StepNumber) => boolean
  choosePcHref?: string
  budgetOnly: boolean
  onGo: (step: StepNumber) => void
}) {
  const labels = ['PC 구성', '예산·목적', budgetOnly ? '비교 기준' : '진단', '추천 플랜']
  return <div className="planner-toolbar">
    {current > 2 && <button type="button" className="button button--ghost"
      onClick={() => onGo((current - 1) as StepNumber)}>← 이전 단계</button>}
    {choosePcHref && <a className="planner-back" href={choosePcHref}>다른 PC 선택</a>}
    <nav className="planner-steps" aria-label="업그레이드 진행 단계">
      {labels.map((label, index) => {
        const step = (index + 1) as StepNumber
        const text = `${step} ${label}`
        const className = step === current ? 'is-current' : step < current ? 'is-complete' : undefined
        return step === current
          ? <span key={label} className={className} aria-current="step">{text}</span>
          : <button key={label} type="button" className={className} disabled={!canGo(step)} onClick={() => onGo(step)}>{text}</button>
      })}
    </nav>
  </div>
}
