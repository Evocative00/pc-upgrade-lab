import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isBoolean, isRecord, isString } from '../../lib/pageState.ts'
import { replacePlannerStep, usePlannerStep, type PlannerStep } from '../../lib/router.ts'
import { usePageState } from '../../lib/usePageState.ts'
import type { PartInput } from '../pc-scan/types.ts'
import { PcParts } from './PlanContext.tsx'
import { GameRequirementsDiagnosis } from './GameRequirementsDiagnosis.tsx'
import { WorkloadDiagnosis } from './WorkloadDiagnosis.tsx'
import { UpgradeGoalForm } from './UpgradeGoalForm.tsx'
import { defaultGoal, goalIsReady, goalSummary, isBudgetInRange, isUpgradeGoal, withGoalDefaults } from './plannerGoal.ts'
import { PlannerStepper } from './PlannerStepper.tsx'
import { UpgradeRecommendationPanel } from './UpgradeRecommendationPanel.tsx'
import type { RecoveryPreview } from './recoveryPreview.ts'
import { useUpgradePlan, type OtherPlanOverrides } from './useUpgradePlan.ts'
import {
  isPlanOption, isPlanOverrides, type PlanOption, type PlanOverrides, type UpgradePartKind,
} from './upgradeRecommendation.ts'
import './planner.css'

// 호환성 검사는 추천 플랜(4단계) 아래에 함께 보여 주므로 단계는 4개다.
type Step = 2 | 3 | 4

const isOtherPlanOverrides = (value: unknown): value is OtherPlanOverrides => isRecord(value) &&
  Object.entries(value).every(([key, edits]) => isPlanOption(key) && isPlanOverrides(edits))

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 100 && value.every((item) => typeof item === 'string' && item.trim().length > 0 && item.length <= 128)

type Props = {
  stateKey: string
  pcName: string
  parts: PartInput[]
  onBackToPc: () => void
  choosePcHref?: string
}

// 진단 아래에 접어 두는 내 PC 부품 목록
function CurrentPc({ pcName, parts }: Pick<Props, 'pcName' | 'parts'>) {
  return <details className="planner-card planner-details">
    <summary>내 PC 부품 보기 · {pcName.trim() || '이름 없는 PC'} ({parts.length}개)</summary>
    <PcParts parts={parts} />
  </details>
}

export function UpgradePlanner({ stateKey, pcName, parts, onBackToPc, choosePcHref }: Props) {
  const [requestedStep, setStep] = usePlannerStep(2)
  const [storedGoal, setGoal] = usePageState(`${stateKey}goal`, defaultGoal, isUpgradeGoal)
  const goal = useMemo(() => withGoalDefaults(storedGoal), [storedGoal])
  const [budgetText, setBudgetText] = usePageState(`${stateKey}budgetText`, String(goal.budgetWon), isString)
  const budgetWon = Number(budgetText)
  // 임시 상태가 없는 직접 주소·초기화 후 방문 기록에서는 조건부터 다시 입력한다.
  // 예전 주소의 5단계(호환성)는 이제 추천 플랜에 포함되어 4단계로 연다.
  const step: Step = requestedStep < 2 || !isBudgetInRange(budgetWon) || !goalIsReady(goal) ? 2 : Math.min(requestedStep, 4) as Step
  useEffect(() => {
    // 이전 주소에서 조건 화면으로 돌아왔다면 입력을 고치는 중에 진단 화면이 열리지 않게 한다.
    if (requestedStep > 2 && step === 2) replacePlannerStep(2)
  }, [requestedStep, step])
  // 추천 안(가성비·추천·최고 성능)과 그 안에서 사용자가 직접 바꾼 부품
  const [option, setOption] = usePageState<PlanOption>(`${stateKey}planOption`, 'BALANCED', isPlanOption)
  const [overrides, setOverrides] = usePageState<PlanOverrides>(`${stateKey}planOverrides`, {}, isPlanOverrides)
  // 선택한 안은 기존 저장 키를 유지하고, 나머지 안은 직접 고른 상품 ID만 따로 둔다.
  const [otherOverrides, setOtherOverrides] = usePageState<OtherPlanOverrides>(`${stateKey}otherPlanOverrides`, {}, isOtherPlanOverrides)
  // 호환성 검사에서 맞지 않아 후보에서 뺀 카탈로그 상품
  const [excludedIds, setExcludedIds] = usePageState<string[]>(`${stateKey}excludedProducts`, [], isIdList)
  const [compareMore, setCompareMore] = usePageState(`${stateKey}compareMore`, false, isBoolean)
  // 같은 PC에서 마지막으로 적용한 제안만 되돌린다. PC 저장·로그인 상태와는 분리한다.
  const [previous, setPrevious] = useState<{
    stateKey: string; goal: typeof goal; option: PlanOption; compareMore: boolean
  } | null>(null)
  // 진단을 보는 동안 추천에 필요한 상품과 가격을 준비한다.
  const planState = useUpgradePlan({ parts, goal, option, overrides, otherOverrides, excludedIds, enabled: step >= 3, compareMore })
  const clearEdits = () => {
    if (Object.keys(overrides).length) setOverrides({})
    if (Object.keys(otherOverrides).length) setOtherOverrides({})
  }
  // PC와 다른 탭의 입력은 그대로 두고 현재 PC의 추천 조건만 새로 시작한다.
  const resetCriteria = () => {
    const initial = defaultGoal()
    setGoal(initial)
    setBudgetText(String(initial.budgetWon))
    setOption('BALANCED')
    clearEdits()
    setPrevious(null)
    setExcludedIds([])
    setCompareMore(false)
  }
  const changeGoal = (next: typeof goal) => {
    // 폼에서 이미 선택된 화질·작업 규모 등을 다시 눌러도 편집은 유지한다.
    if (Object.entries(goal).every(([key, value]) => next[key as keyof typeof goal] === value)) return
    clearEdits()
    setPrevious(null)
    setGoal(next)
    setCompareMore(false)
  }
  const changeBudget = (value: string) => {
    setPrevious(null)
    setBudgetText(value)
    const amount = Number(value)
    if (isBudgetInRange(amount) && amount !== goal.budgetWon) {
      clearEdits()
      setGoal((current) => ({ ...current, budgetWon: amount }))
    }
  }
  const chooseOption = (next: PlanOption) => {
    if (next === option) return
    const edited = Object.keys(overrides).length > 0
    if (edited || otherOverrides[next]) {
      const parked = { ...otherOverrides }
      delete parked[next]
      if (edited) parked[option] = overrides
      setOtherOverrides(parked)
      setOverrides(otherOverrides[next] ?? {})
    }
    setOption(next)
  }
  const results = useRef<HTMLDivElement>(null)
  const returnToResults = useRef(false)
  const editResultGoal = (next?: typeof goal) => {
    if (!next) return setStep(2)
    if (!goalIsReady(next)) return
    // 창 안에서 변경했다가 돌려놓은 선택도 보존한다. 예산만 바꾸면 2단계와 같이 추가 비교를 이어간다.
    const samePurpose = Object.entries(goal).every(([key, value]) =>
      key === 'budgetWon' || JSON.stringify(value) === JSON.stringify(next[key as keyof typeof goal]))
    if (samePurpose && goal.budgetWon === next.budgetWon) return
    returnToResults.current = true
    if (samePurpose) return changeBudget(String(next.budgetWon))
    changeGoal(next)
    setBudgetText(String(next.budgetWon))
  }
  useLayoutEffect(() => {
    if (!returnToResults.current) return
    returnToResults.current = false
    results.current?.focus({ preventScroll: true })
    results.current?.scrollIntoView({ block: 'start' })
  })
  const applyRecovery = (preview: RecoveryPreview) => {
    if (Object.keys(overrides).length || !goalIsReady(preview.goal)) return
    returnToResults.current = true
    if (preview.kind === 'GPU') {
      setPrevious(null)
      chooseOption('BALANCED')
      setOverrides({ GPU: preview.product.id })
      return
    }
    clearEdits()
    setPrevious({ stateKey, goal, option, compareMore })
    setGoal(preview.goal)
    setBudgetText(String(preview.goal.budgetWon))
    setCompareMore(false)
    // 미리 검증한 예산 내 추천으로 연다. 최고 성능은 예산을 50% 넘을 수 있다.
    setOption('BALANCED')
  }
  const undoRecovery = () => {
    if (previous?.stateKey !== stateKey) return
    returnToResults.current = true
    clearEdits()
    setGoal(previous.goal)
    setBudgetText(String(previous.goal.budgetWon))
    setOption(previous.option)
    setCompareMore(previous.compareMore)
    setPrevious(null)
  }
  const override = (kind: UpgradePartKind, value: string | null) => {
    setPrevious(null)
    const next = { ...overrides }
    if (value === null) delete next[kind]
    else next[kind] = value
    setOverrides(next)
  }

  if (step === 2) return <UpgradeGoalForm stateKey={stateKey} pcName={pcName} parts={parts} goal={goal} onChange={changeGoal}
    budgetText={budgetText} onBudgetTextChange={changeBudget} onReset={resetCriteria}
    onBack={onBackToPc} choosePcHref={choosePcHref} onNext={() => setStep(3)} onStep={setStep} />

  return <div className="planner-shell">
    <PlannerStepper current={step} budgetOnly={goal.purpose === 'OFFICE'} choosePcHref={choosePcHref} canGo={(target) => target === 1 || target === 2 || goalIsReady(goal)}
      onGo={(target) => target === 1 ? onBackToPc() : setStep(target)} />
    {step === 3 && <header className="planner-heading">
      <div>
        <h1 tabIndex={-1}>{goal.purpose === 'OFFICE' ? '부품 비교 기준' : '현재 구성 진단'}</h1>
        <p className="planner-goal-line">{goalSummary(goal)} · 예산 ₩{goal.budgetWon.toLocaleString('ko-KR')}</p>
      </div>
    </header>}
    {step === 3 && <div className="planner-main">
        {goal.purpose === 'GAME' ? <GameRequirementsDiagnosis games={goal.games} parts={parts} resolution={goal.resolution} targetFps={goal.targetFps} /> :
          goal.purpose === 'CREATION' || goal.purpose === 'DEVELOPMENT'
            ? <WorkloadDiagnosis programs={goal.programs} parts={parts} workload={goal.workload} videoResolution={goal.videoResolution} /> :
          <section className="planner-card">
            <h2>{pcName.trim() || '이름 없는 PC'}</h2>
            <PcParts parts={parts} />
            <p className="planner-caveat">CPU는 렌더링 점수로, 그래픽카드는 게임 성능 점수로 비교합니다. 점수 차이가 사무 프로그램의 속도 차이를 뜻하지는 않습니다.</p>
          </section>}
      {goal.purpose !== 'OFFICE' && <CurrentPc pcName={pcName} parts={parts} />}
    </div>}
    {step === 4 && <div className="planner-main planner-results" ref={results} tabIndex={-1}>
      <UpgradeRecommendationPanel pcName={pcName} parts={parts} goal={goal} state={planState} option={option}
        onOptionChange={next => { returnToResults.current = next !== option; chooseOption(next) }}
        onEditGoal={editResultGoal} onDiagnosis={() => setStep(3)} onApplyRecovery={applyRecovery}
        previousGoal={previous?.stateKey === stateKey ? previous.goal : undefined} onUndoRecovery={undoRecovery}
        compareMore={compareMore} onCompareMore={(enabled) => { clearEdits(); setCompareMore(enabled) }}
        overrides={overrides} onOverride={override} onResetOverrides={() => setOverrides({})}
        excludedIds={excludedIds} excludedCount={excludedIds.length} onResetExcluded={() => { returnToResults.current = true; clearEdits(); setExcludedIds([]) }}
        onLinkParts={onBackToPc} onExclude={(ids) => { returnToResults.current = true; clearEdits(); setExcludedIds([...new Set([...excludedIds, ...ids])]) }} />
    </div>}
    {step < 4 && <div className="planner-actions">
      <button type="button" className="button button--primary button--lg" onClick={() => setStep((step + 1) as PlannerStep)}>
        추천 플랜 보기 →</button>
    </div>}
  </div>
}
