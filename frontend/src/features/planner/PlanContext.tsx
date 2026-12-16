import { useState } from 'react'
import type { PartInput } from '../pc-scan/types.ts'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import { installedQuantityLabel } from '../pc/partDraft.ts'
import { goalSettings, goalSummary, type UpgradeGoal } from './plannerGoal.ts'
import { PlanDialog } from './PlanDialog.tsx'
import { GoalDialog } from './UpgradeGoalForm.tsx'
import { PlanIcon } from './PlanIcon.tsx'
import { priceLabel, resultVerdict } from './planPresentation.ts'

type ContextProps = {
  goal: UpgradeGoal
  pcName?: string
  parts: PartInput[]
  onEditGoal: (goal: UpgradeGoal) => void
  onLinkParts: () => void
}

export function PcParts({ parts }: Pick<ContextProps, 'parts'>) {
  return <div className="planner-part-grid">
    {parts.map((part, index) => <div key={`${part.type}-${index}`} className="planner-part-item">
      <span>{getPartTypeInfo(part.type).label}</span>
      <strong>{part.displayName} <span className="planner-part-count">{installedQuantityLabel(part)}</span></strong>
    </div>)}
  </div>
}

export function PlanContext({ goal, parts, pcName, onEditGoal, onLinkParts }: ContextProps) {
  const [dialog, setDialog] = useState<'pc' | 'goal' | null>(null)
  const close = () => setDialog(null)
  const game = goal.purpose === 'GAME'
  const budget = goal.budgetWon % 10000 === 0 ? `${goal.budgetWon / 10000}만 원` : priceLabel(goal.budgetWon)
  const names = game ? goal.games : goal.programs
  const settings = goalSettings(goal)
  return <header className="plan-context">
    <div className="plan-conditions">
      <strong><PlanIcon name={game ? 'game' : goal.purpose === 'CREATION' ? 'work' : 'MONITOR'} size={19} />
        {names.join(', ') || goalSummary(goal)}</strong>
      {settings && <span>{settings}</span>}
      <span>예산 {budget}</span>
    </div>
    <button type="button" aria-haspopup="dialog" onClick={() => setDialog('pc')}><PlanIcon name="CASE" />내 PC 구성</button>
    <button type="button" aria-haspopup="dialog" onClick={() => setDialog('goal')}><PlanIcon name="tune" />조건 변경</button>
    {dialog === 'goal' && <GoalDialog parts={parts} goal={goal} onApply={onEditGoal} onClose={close} />}
    {dialog === 'pc' && <PlanDialog title="내 PC 구성" className="plan-pc" onClose={close}>
      <strong>{pcName?.trim() || '이름 없는 PC'}</strong>
      <PcParts parts={parts} />
      <button type="button" className="button button--primary" onClick={onLinkParts}>내 PC 구성 수정</button>
    </PlanDialog>}
  </header>
}

export function PlanVerdict(props: Parameters<typeof resultVerdict>[0]) {
  const { lead, highlight, tail, tone } = resultVerdict(props)
  return <h1 className="plan-conclusion" aria-live="polite" aria-atomic="true">
    {lead}<span className={`is-${tone}`}>{highlight}</span>{tail}
  </h1>
}
