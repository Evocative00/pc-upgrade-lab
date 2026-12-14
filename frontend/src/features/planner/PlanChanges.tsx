import type { PartInput } from '../pc-scan/types.ts'
import { pcFacts } from './workloadEstimate.ts'
import { ramModules, UPGRADE_PART_LABEL, type UpgradePartKind, type UpgradePlan } from './upgradeRecommendation.ts'
import type { ComparisonMetric } from './planComparison.ts'

const won = (amount: number) => `₩${amount.toLocaleString('ko-KR')}`

// 같은 종류의 부품을 모두 교체하므로 첫 번째 모듈의 이름만으로 변경 전 용량을 나타내지 않는다.
function currentName(parts: PartInput[], kind: UpgradePartKind) {
  const present = parts.filter(part => part.type === kind && part.displayName.trim())
  if (!present.length) return '입력 없음'
  const names = present.map(part => part.displayName + (part.quantity > 1 ? ` × ${part.quantity}` : '')).join(' + ')
  if (kind !== 'RAM') return names
  const total = pcFacts(present).ramGiB
  if (total === null) return `${names} · 총용량 미확인`
  const modules = present.map(part =>
    `${Number(part.specs.capacityBytes) / 1024 ** 3}GB${part.quantity > 1 ? ` × ${part.quantity}` : ''}`).join(' + ')
  return present.length === 1 && present[0].quantity === 1 ? modules : `${modules} · 총 ${total}GB`
}

export function PlanChanges({ parts, plan, onEdit, onReset }: {
  parts: PartInput[]; plan: UpgradePlan; onEdit: () => void; onReset: () => void
}) {
  const changes = plan.items.flatMap(({ kind, target, choice }) => {
    if (!choice) return []
    const kit = kind === 'RAM' ? ramModules(choice.specification) : null
    const total = kit && kit.capacityBytes * kit.quantity / 1024 ** 3
    const shortage = total && target.minScore && total < target.minScore ? target.minScore - total : null
    return [{ kind, product: choice, total, shortage, multiple: kit && kit.quantity > 1 }]
  })
  if (!changes.length && !plan.custom) return null
  return <section className="plan-changes" aria-label="선택한 플랜 교체 내역">
    <div className="plan-changes-head">
      <h2>{changes.length ? '교체 부품' : '현재 구성 유지'}</h2>
      {plan.custom && <button type="button" className="link-button" onClick={onReset}>추천대로 되돌리기</button>}
      <button type="button" className="link-button" onClick={onEdit}>구성 직접 수정 <span aria-hidden="true">↓</span></button>
    </div>
    {changes.length > 0 && <ul>{changes.map(({ kind, product, total, shortage, multiple }) =>
      <li key={kind}>
        <span>{UPGRADE_PART_LABEL[kind]}</span>
        <span><span className="visually-hidden">현재 </span>{currentName(parts, kind)}</span>
        <span aria-hidden="true">→</span>
        <b><span className="visually-hidden">교체 후 </span>{product.name}
          {multiple && ` · 총 ${total}GB`}
          {shortage && <small className="planner-over"> · 목표까지 {shortage}GB 부족</small>}
        </b>
        <b>{won(product.priceKrw)}</b>
      </li>)}</ul>}
  </section>
}

export function PlanImpact({ metric }: { metric: ComparisonMetric }) {
  const note = metric.verdict === 'BELOW' ? '이 화질에서는 목표 미달'
    : metric.verdict === 'BORDERLINE' ? '이 화질에서는 목표 경계'
      : metric.game && !metric.verdict ? '이 화질의 목표 달성 여부 미확인' : ''
  return <div className="plan-impact">
    <span>{metric.label}{metric.cpuLimited && ' · CPU 한계 반영'}</span>
    <div aria-label={`현재 ${metric.before}, 교체 후 ${metric.after}`} role="img">
      <span>{metric.before}</span> → <b>{metric.after}</b>
    </div>
    {note && <small>{note}</small>}
  </div>
}
