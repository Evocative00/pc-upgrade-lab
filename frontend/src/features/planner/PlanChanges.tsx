import { useState, type ReactNode } from 'react'
import type { PartInput } from '../pc-scan/types.ts'
import { PlanProductVisual } from './PlanProductVisual.tsx'
import { PlanPriceHistory } from './PlanPriceHistory.tsx'
import { PlanIcon } from './PlanIcon.tsx'
import { installedName, priceLabel, productTitle } from './planPresentation.ts'
import { pcFacts } from './workloadEstimate.ts'
import { PLAN_OPTION_LABEL, ramModules, UPGRADE_PART_LABEL, type UpgradePlan } from './upgradeRecommendation.ts'

type Props = {
  parts: PartInput[]
  plan?: UpgradePlan
  originalBudget?: number
  blocked?: boolean
  onReset?: () => void
  children?: ReactNode
}

function CurrentConfiguration({ parts }: Pick<Props, 'parts'>) {
  const { ramGiB } = pcFacts(parts)
  const description = [
    ...parts.filter(part => part.type === 'CPU' || part.type === 'GPU').map(part => part.displayName),
    ramGiB && `RAM ${ramGiB}GB`,
  ].filter(Boolean)
  return <>
    <h2>현재 PC 유지</h2>
    <p className="plan-variant">{description.join(' · ')}</p>
  </>
}

export function PlanChanges({ parts, plan, originalBudget, blocked, onReset, children }: Props) {
  const changes = plan?.items.flatMap(({ kind, target, choice }) => {
    if (!choice) return []
    const kit = kind === 'RAM' ? ramModules(choice.specification) : null
    const total = kit && kit.capacityBytes * kit.quantity / 1024 ** 3
    const shortage = total && target.minScore && total < target.minScore ? target.minScore - total : null
    return [{ kind, product: choice, total, shortage, kit }]
  }) ?? []
  // 같은 교체안에서는 선택을 기억하고, 재추천으로 새 제품이 생기면 그 부품부터 보여 준다.
  const ids = changes.map(change => change.product.id)
  const [preview, setPreview] = useState({ ids, selected: ids[0] })
  const active = changes.find(change => !preview.ids.includes(change.product.id))
    ?? changes.find(change => change.product.id === preview.selected) ?? changes[0]
  if (ids.length !== preview.ids.length || ids.some(id => !preview.ids.includes(id))) {
    setPreview({ ids, selected: active?.product.id })
  }
  const multiple = changes.length > 1
  const amount = plan?.totalKrw ?? 0
  const budgetOffer = originalBudget !== undefined
  const spare = (originalBudget ?? plan?.budgetWon ?? 0) - amount
  const label = plan ? PLAN_OPTION_LABEL[plan.option] : ''
  return <section className="plan-hero" aria-label="선택한 플랜 교체 내역">
    <div className="plan-studio">
      <PlanProductVisual key={active?.product.id} kind={active?.kind} product={active?.product} />
      {multiple && <div className="plan-visual-tabs" role="group" aria-label="미리 볼 부품 선택">
        {changes.map(({ kind, product }) => <button type="button" key={kind} aria-pressed={active.kind === kind}
          onClick={() => setPreview({ ids, selected: product.id })}>{UPGRADE_PART_LABEL[kind]}</button>)}
      </div>}
    </div>
    <div className="plan-offer">
      <div className={`plan-eyebrow${blocked ? ' is-blocked' : budgetOffer ? ' is-offer' : ''}`}>
        <PlanIcon name={multiple || !active ? 'CASE' : active.kind} size={18} />
        {budgetOffer ? '예산 조정 시 교체안' : <>
          {plan && <span aria-label="선택한 플랜">{label}{plan.custom && ' · 직접 수정'}</span>}
          {active ? multiple ? `교체 부품 ${changes.length}종` : UPGRADE_PART_LABEL[active.kind]
            : plan ? '교체 없음' : '교체할 부품 없음'}
          {blocked && ' · 비호환'}
        </>}
        {plan?.custom && <button type="button" className="link-button" onClick={onReset}>추천대로 되돌리기</button>}
      </div>
      {!active && <CurrentConfiguration parts={parts} />}
      {changes.map(({ kind, product, kit, total, shortage }) => {
        const { model, variant } = productTitle(kind, product.name, kit)
        return <div key={kind} className={multiple ? 'plan-replacement is-multi' : 'plan-replacement'}>
          <h2 className={model.length > 23 ? 'is-long' : undefined} title={product.name}>
            {multiple ? product.name : model}{kit && kit.quantity > 1 && !variant && ` · 총 ${total}GB`}
            {shortage && <small className="planner-over"> · 목표까지 {shortage}GB 부족</small>}
          </h2>
          {multiple ? <b>{priceLabel(product.priceKrw)}</b> : variant && <p className="plan-variant">{variant}</p>}
          <div className="plan-installed">
            <PlanIcon name="swap" size={14} /><span>현재 {installedName(parts, kind)}</span>
            <PlanPriceHistory key={product.id} product={product} />
          </div>
        </div>
      })}
      <div className="plan-amount" role="status" aria-atomic="true">
        <strong><span className="visually-hidden">{budgetOffer ? '조정 시 ' : ''}교체 비용 </span>
          {amount.toLocaleString('ko-KR')}<small>원</small></strong>
        {!active ? '추가 비용 없음' : spare < 0
          ? <span className={budgetOffer ? 'plan-deficit' : 'planner-over'}>{budgetOffer
            ? `${priceLabel(-spare)} 부족` : `예산 ${priceLabel(-spare)} 초과`}</span>
          : <span>{spare === 0 ? '예산 전액 사용' : `예산 잔액 ${priceLabel(spare)}`}</span>}
      </div>
      <div className="plan-offer-actions">{children}</div>
    </div>
  </section>
}
