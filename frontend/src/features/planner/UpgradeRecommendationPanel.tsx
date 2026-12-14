import { useMemo, useRef, useState } from 'react'
import { GPU_BLENDER_DATASET } from './gpuBlenderScores.ts'
import { CPU_GAMING_DATASET } from './cpuGamingScores.ts'
import { supportsFrameEstimate } from './frameEstimate.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import {
  PLAN_OPTION_LABEL, PLAN_OPTIONS, UPGRADE_PART_KINDS, UPGRADE_PART_LABEL,
  type PlanOption, type UpgradePartKind, type UpgradePlan, type UpgradeOptions,
} from './upgradeRecommendation.ts'
import { usePlanCompatibility } from './planCompatibility.ts'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import { AppliedRecovery, RecommendationRecovery, type RecoveryProps } from './RecommendationRecovery.tsx'
import { needsPlatformAlternative } from './platformRecommendation.ts'
import { PlatformAlternative } from './PlatformAlternative.tsx'
import { PlanSummary } from './PlanSummary.tsx'
import { assessPerformance } from './planPerformance.ts'
import { FinalBuild, FrameChange } from './PlanBuild.tsx'
import { PlanChanges, PlanImpact } from './PlanChanges.tsx'
import { PlanOptions } from './PlanOptions.tsx'
import { performanceAtMetric, planPreviews } from './planPreviews.ts'

export { PriceLine } from './UpgradePriceLine.tsx'

function Diagnosis({ state, goal }: { state: UpgradePlanState; goal: UpgradeGoal }) {
  const short = state.selected.filter((kind) => state.targets[kind]?.needed === true)
  const unknown = UPGRADE_PART_KINDS.filter((kind) =>
    state.targets[kind]?.applicable !== false && state.targets[kind]?.needed == null)
  const cpuLimit = state.targets.CPU?.cpuLimited
  const uncertain = state.targets.GPU?.uncertain
  const skipped = goal.purpose === 'GAME' ? goal.games.filter((game) => !supportsFrameEstimate(game)) : []
  const noProfile = goal.purpose === 'OFFICE' || (skipped.length > 0 && skipped.length === goal.games.length)
  if (noProfile) return <p className="planner-warning">
    선택한 용도의 진단 자료가 없어 예산과 부품 성능을 기준으로만 비교합니다.
  </p>
  return <div className="planner-diagnosis-line">
    <span>{state.load.status === 'satisfied' ? '진단 기준' : '현재 PC'}</span>
    {short.length > 0 && <span>부족: <strong>{short.map((kind) => UPGRADE_PART_LABEL[kind]).join(', ')}</strong></span>}
    {unknown.length > 0 && <span>확인 필요: <strong>{unknown.map((kind) => UPGRADE_PART_LABEL[kind]).join(', ')}</strong></span>}
    {!short.length && !unknown.length && !skipped.length && !uncertain?.length &&
      state.load.status !== 'satisfied' && <strong>확인한 항목은 선택한 목표를 충족합니다</strong>}
    {!!cpuLimit?.length && <span className="planner-warning">CPU 한계로 목표 FPS 미달 · {cpuLimit.join(', ')}</span>}
    {!!uncertain?.length && <span className="planner-warning">목표 FPS 경계 또는 추정 범위 밖 · {uncertain.join(', ')}</span>}
    {skipped.length > 0 && <span className="planner-warning">진단에서 제외된 게임 · {skipped.join(', ')}</span>}
    {(goal.purpose === 'CREATION' || goal.purpose === 'DEVELOPMENT') && <span>
      {[
        state.targets.RAM?.minScore && `RAM ${state.targets.RAM.minScore}GB`,
        state.targets.GPU?.minVramGiB && `VRAM ${state.targets.GPU.minVramGiB}GB`,
        state.targets.CPU?.minCores && `CPU ${state.targets.CPU.minCores}코어`,
      ].filter(Boolean).join(' · ')} 이상 기준
    </span>}
  </div>
}

type RecommendationProps = RecoveryProps & {
  previousGoal?: UpgradeGoal
  onUndoRecovery: () => void
  onCompareMore: (enabled: boolean) => void
  option: PlanOption
  // value가 null이면 직접 바꾼 내용을 지운다.
  onOverride: (kind: UpgradePartKind, value: string | null) => void
  excludedCount: number
  onResetExcluded: () => void
  // 호환되지 않는 교체 제품을 빼고 다시 추천 / 내 PC에서 카탈로그 연결
  onExclude: (productIds: string[]) => void
}

export function UpgradeRecommendationPanel(props: RecommendationProps) {
  const { state, goal, excludedCount, onResetExcluded } = props
  const { load, plan, options } = state
  const [metricKey, setMetricKey] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const hasCandidates = state.selected.some((kind) => options?.candidates[kind]?.length)
  const showAlternative = load.status === 'ready' && options && needsPlatformAlternative(props.parts, goal, options)
  const maintained = load.status === 'satisfied' ? assessPerformance(props.parts, goal) : null
  return <section className="planner-plan-card" aria-label="추천 플랜">
    {props.previousGoal && <AppliedRecovery previous={props.previousGoal} goal={goal} undo={props.onUndoRecovery} />}
    {(!maintained || goal.purpose !== 'GAME') && <Diagnosis state={state} goal={goal} />}
    {maintained && <div className="planner-card planner-empty" role="status">
      <div>
        <h2>{maintained.tone === 'good' ? '확인한 기준은 현재 구성으로 충족합니다' : maintained.title}</h2>
        <p>{maintained.detail}</p>
      </div>
      <button type="button" className="button button--ghost" onClick={() => props.onCompareMore(true)}>
        추가 성능 향상 비교</button>
    </div>}
    {props.compareMore && Object.values(state.targets).every((target) => target.applicable === false || target.needed === false) &&
    <div className="planner-price-scope">
      <span>{state.selected.includes('GPU') ? 'CPU와 그래픽카드의 추가 성능 향상을 비교하고 있습니다.'
        : 'CPU 교체로 예상 컴파일 시간이 얼마나 줄어드는지 비교하고 있습니다.'}</span>
      <button type="button" className="link-button" onClick={() => props.onCompareMore(false)}>현재 구성 유지</button>
    </div>}
    {excludedCount > 0 && <p className="planner-warning">호환되지 않는 제품 {excludedCount}개 제외{' '}
      <button type="button" className="button button--ghost" onClick={onResetExcluded}>초기화</button></p>}
    {load.status === 'loading' && <p className="planner-card muted" role="status">제품과 가격을 불러오는 중…</p>}
    {load.status === 'error' && <div className="planner-card planner-empty" role="alert">
      <h2>제품 목록을 불러오지 못했습니다</h2>
      <p className="error">{load.message}</p>
      <button type="button" className="button button--primary" onClick={state.retry}>다시 불러오기</button>
    </div>}
    {load.status === 'ready' && !hasCandidates && <RecommendationRecovery {...props} board={!!showAlternative} />}
    {showAlternative &&
      <PlatformAlternative emphasize={!hasCandidates} parts={props.parts} goal={goal} products={load.products} selected={state.selected}
        excludedIds={props.excludedIds} includeEstimates={props.includeEstimates} onLinkParts={props.onLinkParts} />}
    {load.status === 'ready' && hasCandidates && plan && options && <PlanResults key={attempt} {...props} plan={plan} options={options}
      board={!!showAlternative} metricKey={metricKey} onMetric={setMetricKey}
      onRetryCompatibility={() => setAttempt((value) => value + 1)} />}
  </section>
}

function RankingMethod({ goal }: { goal: UpgradeGoal }) {
  if (goal.purpose === 'GAME') return <>
    <p>각 한도에서 선택한 게임의 사양과 목표 FPS를 함께 확인합니다. 모두 충족할 것으로 예상되는 구성이 있으면 그중에서
      가성비는 비용 대비 성능 향상 폭을, 추천과 최고 성능은 성능 향상 폭을 비교합니다. 최고 성능은 예산의 1.5배까지 검토합니다.</p>
    <p>목표를 모두 채우기 어려우면 확인된 부족 항목을 가장 많이 해결하는 구성을 먼저 보여 줍니다.</p>
    <p>CPU 게임 점수에는 실측 외 단일 스레드·클럭·구조로 환산한 팀 추정이 포함됩니다.</p>
    <a href={CPU_GAMING_DATASET.sourceUrl} target="_blank" rel="noreferrer">CPU 게임 점수 기준 자료</a>
  </>
  if (goal.purpose === 'OFFICE') return <p>CPU는 렌더 점수, GPU는 게임 상대 점수로 비교합니다. 사무 프로그램의 속도는 따로 추정하지 않습니다.</p>
  return <>
    <p>같은 수의 부족 항목을 해결하면 추천은 예산 안에서, 최고 성능은 예산의 1.5배 안에서 개선 폭이 가장 큰 구성을 고릅니다.
      가성비는 예산 안에서 비용 대비 개선 폭을 비교합니다. 메모리 용량은 필요한 만큼만 반영합니다.</p>
    {goal.programs.length > 1 && <p>프로그램별 개선율에 같은 비중을 둡니다. 비교 기준을 바꿔도 추천 순서는 같습니다.</p>}
    {goal.programs.includes('Blender') && <p>Blender는 <a href={GPU_BLENDER_DATASET.sourceUrl} target="_blank" rel="noreferrer">Blender Open Data</a>의
      렌더 점수로 비교합니다. CPU와 GPU를 함께 검토할 때는 더 빠른 장치 한 대를 기준으로 합니다.</p>}
    {goal.programs.includes('Premiere Pro') && <p>Premiere Pro는 {goal.videoResolution} 영상의 H.264 내보내기 시간 추정식을 사용합니다.</p>}
    {goal.programs.includes('DaVinci Resolve') && <p>DaVinci Resolve는 CPU 렌더 점수와 GPU 상대 점수의 개선율을 같은 비중으로 반영합니다.</p>}
    {goal.purpose === 'DEVELOPMENT' && <p>CPU는 리눅스 커널 컴파일 예상 시간으로 비교합니다. 그래픽카드는 VRAM이 부족할 때만 검토합니다.</p>}
    <p>표시한 배율은 부품별 지표의 변화입니다. 실제 작업 시간은 프로젝트와 설정에 따라 달라집니다.</p>
  </>
}

function PlanResults(props: RecommendationProps & {
  plan: UpgradePlan; options: UpgradeOptions; board: boolean; onRetryCompatibility: () => void
  metricKey?: string; onMetric: (key: string) => void
}) {
  const { parts, goal, state, plan, option, options, onOptionChange, overrides, onOverride, onResetOverrides,
    onExclude, onLinkParts, onRetryCompatibility, metricKey, onMetric } = props
  const heading = useRef<HTMLHeadingElement>(null)
  const summary = useRef<HTMLElement>(null)
  const checks = useRef<HTMLDetailsElement>(null)
  const displayed = state.displayedPlans ?? options.plans
  const { previews, initial } = useMemo(() => planPreviews(parts, goal, options.plans.BALANCED, displayed),
    [parts, goal, options.plans, displayed])
  const { finalParts, performance, metrics } = previews[option]
  const metric = metrics.find(row => row.key === metricKey) ?? metrics.find(row => row.key === initial?.key)
  const products = plan.items.flatMap(item => item.choice ? [item.choice] : [])
  const compat = usePlanCompatibility(finalParts, plan)
  const blocked = compat.result?.status === 'INCOMPATIBLE'
  const hasChanges = PLAN_OPTIONS.some(key => displayed[key].items.some(item => item.choice) || options.plans[key].items.some(item => item.choice))
  function showBuild(review: boolean) {
    const target = review && checks.current ? checks.current.querySelector('summary') : heading.current
    if (review && checks.current) checks.current.open = true
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'start' })
  }
  function reviewPlan() {
    summary.current?.focus({ preventScroll: true })
    summary.current?.scrollIntoView({ block: 'start' })
  }
  const attributions = [...new Map(plan.items.flatMap((item) => item.choice?.attributions ?? [])
    .map((entry) => [entry.url, entry])).values()]

  return <>
    <PlanSummary label="선택한 플랜 요약" costLabel={`${PLAN_OPTION_LABEL[plan.option]}${plan.custom ? ' (직접 수정)' : ''} · 교체 비용`}
      products={products} totalKrw={plan.totalKrw} budgetWon={plan.budgetWon}
      performance={performanceAtMetric(performance, metric)}
      compat={compat} onRetry={onRetryCompatibility} game={goal.purpose === 'GAME'} summaryRef={summary}
      onReview={() => showBuild(true)}
      impact={metric && products.length > 0 && <PlanImpact metric={metric} />}
      changes={<PlanChanges parts={parts} plan={plan} onEdit={() => showBuild(false)} onReset={onResetOverrides} />}>
      {!plan.custom && !products.length && plan.items.some(item => item.target.needed || item.target.reviewForFps) &&
        <small>{plan.reason}</small>}
    </PlanSummary>
    <RecommendationRecovery {...props} blocked={blocked}>
      {hasChanges && <PlanOptions previews={previews} metric={metric} onMetric={onMetric} option={option}
        onOptionChange={onOptionChange} targetFps={goal.targetFps} blocked={blocked} cheapestFixKrw={options.cheapestFixKrw} />}
    </RecommendationRecovery>
    <section className="planner-card planner-build-card">
      <FinalBuild parts={parts} checks={checks} finalParts={finalParts} compat={compat} plan={plan} state={state} overrides={overrides} onOverride={onOverride}
        onExclude={onExclude} onLinkParts={onLinkParts} heading={heading} onReviewPlan={reviewPlan} />
      {goal.purpose === 'GAME' && products.length > 0 && <FrameChange blocked={blocked} metrics={metrics} goal={goal} />}
      <details className="planner-details"><summary>계산 기준·주의</summary>
        <p>가격과 성능은 추정치입니다. 메인보드는 유지하고 CPU 소켓과 메모리 규격이 맞는 제품을 검토합니다.
          판매가는 관측 후 48시간부터 재확인을 권하고, 7일이 지나면 지난 판매가로 표시합니다. 참고 추정가는 과거 판매가, 모델 가격, 출시가 또는 유사 제품 가격을 사용합니다.</p>
        <RankingMethod goal={goal} />
        {attributions.map((entry) => <p key={entry.url}>{entry.notice}{' '}
          <a href={entry.url} target="_blank" rel="noreferrer">{entry.name}</a>{' · '}
          <a href={entry.licenseUrl} target="_blank" rel="noreferrer">{entry.license}</a></p>)}
      </details>
    </section>
  </>
}
