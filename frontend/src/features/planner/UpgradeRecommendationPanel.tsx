import { useMemo, useRef, useState, type RefObject } from 'react'
import type { PartInput } from '../pc-scan/types.ts'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import { METRIC_LABEL } from './workloadRanking.ts'
import { GPU_BLENDER_DATASET } from './gpuBlenderScores.ts'
import { CPU_GAMING_DATASET } from './cpuGamingScores.ts'
import { estimateGameFrames, frameText, supportsFrameEstimate, type FrameEstimate } from './frameEstimate.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import {
  applyPlan, KEEP, PLAN_OPTION_LABEL, PLAN_OPTIONS, UPGRADE_PART_KINDS, UPGRADE_PART_LABEL,
  type PlanOption, type PlanOverrides, type UpgradePartKind, type UpgradePlan,
} from './upgradeRecommendation.ts'
import { COMPAT_CLASS, COMPAT_TEXT, usePlanCompatibility, type PlanCompatibility } from './planCompatibility.ts'
import { CompatibilityFooter, CompatibilitySummary } from './UpgradeCompatibilityPanel.tsx'
import type { UpgradePlanState } from './useUpgradePlan.ts'
import { pcFacts } from './workloadEstimate.ts'
import { AppliedRecovery, RecommendationRecovery, type RecoveryProps } from './RecommendationRecovery.tsx'
import { needsPlatformAlternative } from './platformRecommendation.ts'
import { PlatformAlternative } from './PlatformAlternative.tsx'
import { PriceLine } from './UpgradePriceLine.tsx'
import { PlanSummary } from './PlanSummary.tsx'
import { assessPerformance, workloadIndicator, type PlanPerformance } from './planPerformance.ts'
import { PRICE_LABEL, priceBasis } from './planPricing.ts'

export { PriceLine }

const OPTION_HINT: Record<PlanOption, string> = {
  VALUE: '가격 대비 성능',
  BALANCED: '예산 안 최고 성능',
  BEST: '예산 +50%까지',
}

const won = (amount: number) => `₩${amount.toLocaleString('ko-KR')}`

type KeyMetric = { label: string; before: string; after: string; verdict: FrameEstimate['target'] }

const presetName = (label: string) => label.replace(/\s*\(.*\)$/, '')

/**
 * 안을 비교할 대표 수치 한 가지.
 * 게임: 자료가 있는 첫 게임에서 목표 FPS를 넘는 가장 높은 화질의 예상 프레임(없으면 가장 낮은 화질).
 * 작업: 교체한 부품과 관련된 대표 수치. 복수 작업의 순위는 모든 프로그램을 반영한다.
 */
function keyMetric(parts: PartInput[], after: PartInput[], plan: UpgradePlan, goal: UpgradeGoal): KeyMetric | null {
  if (goal.purpose === 'GAME') {
    const game = goal.games.find(supportsFrameEstimate)
    if (!game) return null
    const before = estimateGameFrames(parts, game, goal.resolution, goal.targetFps)
    const next = estimateGameFrames(after, game, goal.resolution, goal.targetFps)
    const meeting = next.map((estimate, index) => ({ estimate, index })).filter(({ estimate }) => estimate.target === 'MEETS')
    const index = meeting.length ? meeting[meeting.length - 1].index : 0
    if (!before[index] || !next[index]) return null
    return { label: `${game} · ${presetName(next[index].preset.label)}`, before: frameText(before[index]), after: frameText(next[index]),
      verdict: next[index].target }
  }
  if (goal.purpose === 'CREATION' || goal.purpose === 'DEVELOPMENT') {
    const replacements = plan.items.filter((item) => item.choice)
    if (replacements.length === 1 && replacements[0].target.metric?.basis === 'VRAM') {
      const current = pcFacts(parts).vramGiB
      const next = pcFacts(after).vramGiB
      if (current !== null && next !== null) {
        return { label: '그래픽 메모리', before: `${current}GB`, after: `${next}GB`, verdict: null }
      }
    }
    if (replacements.length === 1 && replacements[0].kind === 'RAM') {
      const current = pcFacts(parts).ramGiB
      const next = pcFacts(after).ramGiB
      if (current !== null && next !== null) {
        return { label: '메모리 총용량', before: `${current}GB`, after: `${next}GB`, verdict: null }
      }
    }
    const program = goal.programs[0]
    const cpuChanged = replacements.some(item => item.kind === 'CPU')
    const before = workloadIndicator(parts, goal, cpuChanged)
    const next = workloadIndicator(after, goal, cpuChanged)
    if (!before || !next) return null
    return { label: `${program} · ${before.title}`, before: before.value, after: next.value, verdict: null }
  }
  return null
}

// 앞 카드와 같은 조합일 때 표시(조사까지 맞춘 문구)
const SAME_AS: Record<PlanOption, string> = { VALUE: '가성비와 같은 구성', BALANCED: '추천과 같은 구성', BEST: '최고 성능과 같은 구성' }

// 같은 제품을 고른 안인지(카드에 '같은 구성' 표시용)
const planKey = (plan: UpgradePlan) => plan.items.map((item) => item.choice?.id ?? '-').join('|')
// 카드에 보일 짧은 이름: 제조사·쿨러 이름을 줄여 칩셋 위주로 보여 준다.
const shortName = (name: string) => name
  .replace(/^(AMD|Intel|NVIDIA|MSI|Sapphire|Gigabyte|ASUS|ASRock|Corsair|G\.SKILL|Kingston|Samsung)\s+/i, '')
  .replace(/\b(PULSE|VENTUS|WINDFORCE|EAGLE|GAMING|Challenger|Phantom|TUF|DUAL|SFF|OC|PLUS|LHR|OCV1|2X|3X|X)\b/gi, '')
  .replace(/\s+/g, ' ').trim()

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

const FRAME_VERDICT = { MEETS: '목표 FPS 충족', BORDERLINE: '목표 경계', BELOW: '목표 미달' }

type Preview = { finalParts: PartInput[]; performance: PlanPerformance; metric: KeyMetric | null }
function preview(parts: PartInput[], plan: UpgradePlan, goal: UpgradeGoal): Preview {
  const finalParts = applyPlan(parts, plan)
  return { finalParts, performance: assessPerformance(finalParts, goal), metric: keyMetric(parts, finalParts, plan, goal) }
}

function OptionCards({ previews, state, option, onOptionChange, blocked }: {
  blocked: boolean
  previews: ReadonlyMap<PlanOption, Preview>; state: UpgradePlanState; option: PlanOption; onOptionChange: (option: PlanOption) => void
}) {
  const plans = state.options?.plans
  if (!plans) return null
  const displayed = (key: PlanOption) => key === option && state.plan?.custom ? state.plan : plans[key]
  const same = PLAN_OPTIONS.every((key) => planKey(displayed(key)) === planKey(displayed(option)))
  return <div className="planner-compare">
    <div className="planner-compare-title">
      <h2>플랜 비교</h2>
      <span>{state.plan?.custom ? '다른 안을 선택하면 직접 변경한 부품이 초기화됩니다.'
        : same ? '현재 조건에서는 세 가지 안의 교체 부품이 같습니다.'
          : state.targets.CPU?.metric ? '작업에 필요한 사양을 먼저 채운 뒤 예상 성능을 비교합니다.'
            : state.options?.gameContext ? '모든 게임 목표를 충족하는 구성을 우선합니다. 호환성은 선택한 플랜만 검사합니다.'
            : '부품 성능 점수로 비교합니다. 호환성은 선택한 구성만 검사합니다.'}</span>
    </div>
    <div className="planner-option-labels" aria-hidden="true">
      <span>플랜</span><span>교체 비용</span><span>예상 성능</span><span>교체 부품</span>
    </div>
    <div className="planner-options" role="radiogroup" aria-label="추천 안">
      {PLAN_OPTIONS.map((value, index) => {
        const plan = displayed(value)
        const { performance, metric } = previews.get(value)!
        const changed = plan.items.filter((item) => item.choice)
        const sameAs = !same && PLAN_OPTIONS.slice(0, index).find((other) => planKey(displayed(other)) === planKey(plan))
        const kinds = changed.flatMap((item) => item.choice ? [item.choice.priceKind] : [])
        const selected = option === value
        const incompatible = blocked && planKey(plan) === planKey(displayed(option))
        return <button key={value} type="button" role="radio" aria-checked={selected} tabIndex={selected ? 0 : -1}
          className="planner-option" onClick={() => onOptionChange(value)}
          onKeyDown={(event) => {
            const count = PLAN_OPTIONS.length
            const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index + 1) % count
              : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (index + count - 1) % count
                : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : null
            if (next === null) return
            event.preventDefault()
            event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus()
            onOptionChange(PLAN_OPTIONS[next])
          }}>
          <span className="planner-option-head">
            <strong>{PLAN_OPTION_LABEL[value]}</strong>
            <small>{plan.custom ? '직접 수정' : OPTION_HINT[value]}</small>
          </span>
          <span className="planner-option-price">{changed.length ? won(plan.totalKrw) : '현재 구성 유지'}
            {plan.totalKrw > plan.budgetWon && <small className="planner-option-over">{won(plan.totalKrw - plan.budgetWon)} 초과</small>}
          </span>
          <span className="planner-option-result">
            {metric ? <>
              <small>{metric.label}</small>
              <strong>{metric.after}</strong>
            </> : <strong>{changed.length ? `부품 ${changed.length}개 교체` : '교체 없음'}</strong>}
            {incompatible ? <span className="plan-verdict is-danger">비호환 · 부품 변경 필요</span>
              : <span className={`plan-verdict is-${performance.tone}`}>{performance.title}</span>}
          </span>
          <span className="planner-option-parts">
            <span>{changed.length
              ? changed.map((item) => shortName(item.choice!.name)).join(' + ')
              : plan.custom ? '직접 선택한 구성' : plan.items.some((item) => item.target.needed === true)
                ? state.options?.cheapestFixKrw == null ? '목표를 충족하는 상품 미확인' : `부족한 부품 한 종류 교체 · ${won(state.options.cheapestFixKrw)}부터`
                : performance.tone === 'good' ? '바꿀 필요 없음' : '목표 충족 확인 필요'}</span>
            {sameAs && <small>{SAME_AS[sameAs]}</small>}
            {kinds.some((kind) => kind !== 'CURRENT') && <small>{priceBasis(kinds)}</small>}
          </span>
        </button>
      })}
    </div>
  </div>
}

/** 최종 구성 + 호환성: 부품마다 교체·유지와 호환성 판정을 한 줄에 보여 준다. 부품 목록은 여기 한 곳에만 있다. */
function FinalBuild({ finalParts, compat, plan, state, overrides, onOverride, onExclude, onLinkParts, heading }: {
  finalParts: PartInput[]; compat: PlanCompatibility; plan: UpgradePlan; state: UpgradePlanState; heading: RefObject<HTMLHeadingElement | null>
  overrides: PlanOverrides; onOverride: (kind: UpgradePartKind, value: string | null) => void
  onExclude: (productIds: string[]) => void; onLinkParts: () => void
}) {
  // 지금 구성에 없는 부품을 새로 추가하는 경우도 목록에 나오도록 최종 구성 기준으로 그린다.
  return <div className="planner-final">
    <div className="planner-final-head">
      <h2 ref={heading} tabIndex={-1}>최종 구성 <small>교체 {plan.items.filter((item) => item.choice).length}개{plan.custom && ' · 직접 바꾼 구성'}</small></h2>
    </div>
    <CompatibilitySummary compat={compat} hasGpu={finalParts.some((part) => part.type === 'GPU' && part.displayName.trim())}
      onExclude={(ids) => { heading.current?.focus({ preventScroll: true }); onExclude(ids) }} />
    <ul>{finalParts.map((part, index) => {
      const partCompat = compat.byIndex[index]
      const item = plan.items.find((candidate) => candidate.kind === part.type)
      const choice = item?.choice && part.displayName === item.choice.name ? item.choice : null
      const candidates = item ? state.options?.candidates[item.kind] ?? [] : []
      const basis = item?.target.metric?.basis
      const measure = basis ? METRIC_LABEL[basis] : item?.kind === 'RAM' ? '용량' : '성능 점수'
      const ratioText = (ratio: number) => `${measure} 약 ${ratio.toFixed(1)}배`
      const rowClass = [choice && 'is-replaced', partCompat?.status === 'INCOMPATIBLE' && 'is-bad'].filter(Boolean).join(' ')
      return <li key={`${part.type}-${index}`} className={rowClass || undefined}>
        <span className="planner-final-type">
          {/* 부품마다 호환성 상태 점: 초록 호환 · 노랑 확인 필요 · 빨강 비호환 · 회색 검사 제외 */}
          <span className={`planner-compat-dot${partCompat ? ` is-${partCompat.status === 'UNCHECKED' ? 'unchecked' : COMPAT_CLASS[partCompat.status]}` : ''}`}
            title={partCompat ? COMPAT_TEXT[partCompat.status] : undefined} aria-label={partCompat ? COMPAT_TEXT[partCompat.status] : undefined} />
          {getPartTypeInfo(part.type).label}</span>
        <div className="planner-final-name">
          <strong>{part.displayName}{part.quantity > 1 && ` · ${part.type === 'RAM' ? '모듈 ' : ''}${part.quantity}개`}</strong>
          {choice && item
            ? <small>{shortName(item.currentLabel)} → {choice.ratio ? ratioText(choice.ratio) : '기존 성능 비교 불가'}
              {item.target.applicable === false ? ' · 별도 기준 없음'
                : item.meets === false ? ' · 목표 미달' : item.meets === null ? ' · 목표 충족 확인 필요' : ''}</small>
            : item?.note && <small>{item.note}</small>}
          {partCompat?.status === 'INCOMPATIBLE' && partCompat.messages.map((message) =>
            <small key={message} className="planner-compat-warning">{message}</small>)}
          {item && candidates.length > 0 && <label className="planner-swap">
            <span>{overrides[item.kind] ? '직접 변경' : '변경'}</span>
            <select aria-label={`${UPGRADE_PART_LABEL[item.kind]} 변경`} value={item.choice?.id ?? KEEP}
              onChange={(event) => onOverride(item.kind, event.target.value)}>
              <option value={KEEP}>지금 부품 유지</option>
              {candidates.map((product) => <option key={product.id} value={product.id}>
                {product.name} · {won(product.priceKrw)}{product.ratio ? ` · ${ratioText(product.ratio)}` : ''}
                {product.priceKind !== 'CURRENT' && ` · ${PRICE_LABEL[product.priceKind]}`}
                {product.meetsTarget === false ? ' · 목표 미달' : ''}
              </option>)}
            </select>
          </label>}
        </div>
        <span className="planner-final-status">{choice ? <PriceLine product={choice} />
          : <span className="badge badge--empty">유지</span>}</span>
      </li>
    })}</ul>
    <CompatibilityFooter compat={compat} onLinkParts={onLinkParts} />
  </div>
}

function FrameChange({ parts, plan, goal }: { parts: PartInput[]; plan: UpgradePlan; goal: UpgradeGoal }) {
  const games = goal.games.filter(supportsFrameEstimate)
  if (!games.length || !plan.items.some((item) => item.choice)) return null
  const after = applyPlan(parts, plan)
  const rows = games.flatMap((game) => {
    const before = estimateGameFrames(parts, game, goal.resolution, goal.targetFps)
    const next = estimateGameFrames(after, game, goal.resolution, goal.targetFps)
    return before.map((estimate, index) => ({ game, preset: estimate.preset.label, before: estimate, after: next[index] }))
  })
  return <details className="planner-details planner-frame-change">
    <summary>게임별 예상 프레임 전체 보기</summary>
    <table>
      <thead><tr><th>게임 · 품질</th><th>지금</th><th>최종 구성</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={`${row.game}-${row.preset}`}>
        <td>{row.game} · {row.preset}</td><td>{frameText(row.before)}</td>
        <td className={row.after?.target === 'MEETS' ? 'is-meets' : undefined}>{row.after ? frameText(row.after) : '추정 불가'}
          {row.after?.cpuLimited && <small> CPU 한계</small>}</td>
      </tr>)}</tbody>
    </table>
  </details>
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
    {load.status === 'ready' && hasCandidates && plan && options && <PlanResults key={attempt} {...props} plan={plan} board={!!showAlternative}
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
    {goal.programs.length > 1 && <p>프로그램별 개선율에 같은 비중을 둡니다. 카드에는 대표 수치 하나를 표시합니다.</p>}
    {goal.programs.includes('Blender') && <p>Blender는 <a href={GPU_BLENDER_DATASET.sourceUrl} target="_blank" rel="noreferrer">Blender Open Data</a>의
      렌더 점수로 비교합니다. CPU와 GPU를 함께 검토할 때는 더 빠른 장치 한 대를 기준으로 합니다.</p>}
    {goal.programs.includes('Premiere Pro') && <p>Premiere Pro는 {goal.videoResolution} 영상의 H.264 내보내기 시간 추정식을 사용합니다.</p>}
    {goal.programs.includes('DaVinci Resolve') && <p>DaVinci Resolve는 CPU 렌더 점수와 GPU 상대 점수의 개선율을 같은 비중으로 반영합니다.</p>}
    {goal.purpose === 'DEVELOPMENT' && <p>CPU는 리눅스 커널 컴파일 예상 시간으로 비교합니다. 그래픽카드는 VRAM이 부족할 때만 검토합니다.</p>}
    <p>표시한 배율은 부품별 지표의 변화입니다. 실제 작업 시간은 프로젝트와 설정에 따라 달라집니다.</p>
  </>
}

function PlanResults(props: RecommendationProps & { plan: UpgradePlan; board: boolean; onRetryCompatibility: () => void }) {
  const { parts, goal, state, plan, option, onOptionChange, overrides, onOverride, onResetOverrides,
    onExclude, onLinkParts, onRetryCompatibility } = props
  const plans = state.options?.plans
  const heading = useRef<HTMLHeadingElement>(null)
  const previews = useMemo(() => {
    const results = new Map<PlanOption, Preview>()
    const combinations = new Map<string, Preview>()
    if (!plans) return results
    for (const key of PLAN_OPTIONS) {
      const displayed = key === option ? plan : plans[key]
      const combination = planKey(displayed)
      const result = combinations.get(combination) ?? preview(parts, displayed, goal)
      combinations.set(combination, result)
      results.set(key, result)
    }
    return results
  }, [parts, plans, goal, option, plan])
  const { finalParts, performance, metric } = previews.get(option)!
  const products = plan.items.flatMap((item) => item.choice ? [item.choice] : [])
  const compat = usePlanCompatibility(finalParts, plan)
  const hasChanges = plans && PLAN_OPTIONS.some((key) => plans[key].items.some((item) => item.choice))
  const attributions = [...new Map(plan.items.flatMap((item) => item.choice?.attributions ?? [])
    .map((entry) => [entry.url, entry])).values()]

  return <>
    <PlanSummary label="선택한 플랜 요약" costLabel={`${PLAN_OPTION_LABEL[plan.option]}${plan.custom ? ' (직접 수정)' : ''} · 교체 비용`}
      products={products} totalKrw={plan.totalKrw} budgetWon={plan.budgetWon}
      performance={performance} compat={compat} onRetry={onRetryCompatibility}
      onReview={() => heading.current?.focus()}>
      {metric && products.length > 0 && compat.result?.status !== 'INCOMPATIBLE' && <small className="plan-metric">{metric.label} · {metric.before} → <b>{metric.after}</b>
        {metric.verdict && metric.verdict !== 'MEETS' && ` · ${FRAME_VERDICT[metric.verdict]}`}</small>}
      {!plan.custom && !products.length && plan.items.some(item => item.target.needed || item.target.reviewForFps) &&
        <small>{plan.reason}</small>}
      {plan.custom && !products.length && <small>현재 부품을 모두 유지합니다.</small>}
      {plan.custom && <button type="button" className="link-button" onClick={onResetOverrides}>추천대로 되돌리기</button>}
    </PlanSummary>
    <RecommendationRecovery {...props} blocked={compat.result?.status === 'INCOMPATIBLE'}>
      {hasChanges && <OptionCards blocked={compat.result?.status === 'INCOMPATIBLE'} previews={previews} state={state} option={option} onOptionChange={onOptionChange} />}
    </RecommendationRecovery>
    <section className="planner-card planner-build-card">
      <FinalBuild finalParts={finalParts} compat={compat} plan={plan} state={state} overrides={overrides} onOverride={onOverride}
        onExclude={onExclude} onLinkParts={onLinkParts} heading={heading} />
      {goal.purpose === 'GAME' && <FrameChange parts={parts} plan={plan} goal={goal} />}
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
