import type { PartInput } from '../pc-scan/types.ts'
import type { ComparisonMetric } from './planComparison.ts'
import type { PlanPerformance } from './planPerformance.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { RESOLUTION_TEXT } from './resolutionText.ts'
import { UPGRADE_PART_LABEL, type ramModules, type UpgradePartKind } from './upgradeRecommendation.ts'
import { pcFacts } from './workloadEstimate.ts'

export function priceLabel(amount: number) {
  return `${amount.toLocaleString('ko-KR')}원`
}

// 시리즈 이름은 표시만 분리한다. 상품 식별과 계산에는 원래 ID, 이름과 제원을 쓴다.
const models = {
  GPU: /\b(?:(?:GeForce\s+)?(?:GTX|RTX)\s*\d{3,4}(?:\s*Ti)?(?:\s*SUPER)?|(?:Radeon\s+)?RX\s*\d{3,4}(?:\s*XT[X]?)?|(?:Intel\s+)?Arc\s+[AB]\d{3})\b/i,
  CPU: /\b(?:Core\s+(?:Ultra\s+|i)[3579][- ]\d{3,5}[a-z]*|Ryzen\s+[3579]\s+\d{4}[a-z0-9]*)\b/i,
}

export function productTitle(kind: UpgradePartKind, name: string, kit?: ReturnType<typeof ramModules>) {
  if (kind === 'RAM') {
    // 제원에 적힌 수량과 용량이 이름의 키트 표기와 일치할 때만 제목과 규격을 분리한다.
    if (kit && kit.quantity > 1) {
      const each = kit.capacityBytes / 1024 ** 3
      const total = each * kit.quantity
      const suffix = ` ${total}GB (${kit.quantity}x${each}GB)`
      const parts = name.endsWith(suffix) && /^(.+) (DDR\d-\d+(?: CL\d+)?)$/.exec(name.slice(0, -suffix.length))
      if (parts) return { model: `${parts[1]} ${total}GB`, variant: `${parts[2]} · ${each}GB × ${kit.quantity}` }
    }
    return { model: name, variant: '' }
  }
  const match = models[kind].exec(name)
  if (!match) return { model: name, variant: '' }
  const prefix = name.slice(0, match.index).trim()
  const suffix = name.slice(match.index + match[0].length).trim()
  return { model: match[0], variant: [prefix, suffix].filter(Boolean).join(' · ') }
}

export function installedName(parts: PartInput[], kind: UpgradePartKind) {
  const present = parts.filter(part => part.type === kind)
  if (!present.length) return '입력 없음'
  const names = present.map(part => (part.displayName.trim() || '제품명 미확인')
    + (part.quantity > 1 ? ` × ${part.quantity}` : '')).join(' + ')
  if (kind !== 'RAM') return names
  // 메모리 전체 교체 전후는 모듈 하나의 용량과 수량을 구분한다.
  const total = present.some(part => !part.displayName.trim()) ? null : pcFacts(present).ramGiB
  if (total === null) return `${names} · 총용량 미확인`
  const modules = present.map(part =>
    `${Number(part.specs.capacityBytes) / 1024 ** 3}GB${part.quantity > 1 ? ` × ${part.quantity}` : ''}`).join(' + ')
  return present.length === 1 && present[0].quantity === 1 ? modules : `${modules} · 총 ${total}GB`
}

type Verdict = { lead: string; highlight: string; tail: string; tone: 'accent' | 'warning' | 'danger' }
type Outcome = {
  goal: UpgradeGoal
  changed: UpgradePartKind[]
  performance: PlanPerformance
  metric?: ComparisonMetric
  conflict?: string
  extraBudget?: number
  ramShortage?: number
  custom: boolean
}

// 우선순위는 장착 불가 → 검증된 조건 변경 제안 → 현재 선택한 구성의 종합 판정이다.
export function resultVerdict({ goal, changed, performance, metric, conflict, extraBudget, ramShortage, custom }: Outcome): Verdict {
  const fps = `${goal.targetFps} FPS`
  const swap = changed.map(kind => UPGRADE_PART_LABEL[kind]).join('·')
  if (conflict) {
    const power = conflict === 'GPU_PSU_WATTAGE'
    return { lead: power ? '이 그래픽카드에는 ' : '이 구성은 ', highlight: power ? '파워 출력' : '부품 조합',
      tail: power ? '이 부족해요' : '을 바꿔야 해요', tone: 'danger' }
  }
  if (extraBudget && extraBudget > 0) return {
    lead: goal.purpose === 'GAME' ? `${fps}를 목표로 하면 ` : '목표 사양을 맞추려면 ',
    highlight: priceLabel(extraBudget), tail: '이 더 필요해요', tone: 'warning',
  }
  if (performance.tone === 'good') {
    if (!swap) {
      const premiere = goal.purpose === 'CREATION' && goal.programs.length === 1 && goal.programs[0] === 'Premiere Pro'
      const resolution = RESOLUTION_TEXT[goal.videoResolution]
      return { lead: premiere ? `${resolution} 편집에는 ` : '선택한 목표에는 ', highlight: '지금 PC', tail: '로 충분해요', tone: 'accent' }
    }
    if (metric?.game && metric.verdict !== 'MEETS') {
      return { lead: '선택한 게임은 ', highlight: '다른 화질', tail: '에서 목표 충족 예상', tone: 'warning' }
    }
    return { lead: `${swap} 교체로 `, highlight: goal.purpose === 'GAME' ? fps : '목표 사양',
      tail: goal.purpose === 'GAME' ? ' 달성 예상' : ' 충족 예상', tone: 'accent' }
  }
  if (ramShortage && ramShortage > 0 && performance.tone === 'danger') {
    const faster = metric?.kind === 'PREMIERE_EXPORT' && metric.seconds &&
      metric.seconds.after.low < metric.seconds.before.low && metric.seconds.after.high < metric.seconds.before.high
    return { lead: faster ? '내보내기는 빨라져도 ' : '목표 사양까지 ', highlight: `메모리 ${ramShortage}GB`,
      tail: '가 더 필요해요', tone: 'warning' }
  }
  if (!swap && !custom) return { lead: '현재 조건에서는 ', highlight: '자동 교체를 보류', tail: '했어요', tone: 'warning' }
  if (performance.tone === 'neutral') return { lead: '이 용도는 ', highlight: '부품 성능 비교', tail: '만 가능해요', tone: 'warning' }
  if (performance.tone === 'caution') return { lead: '목표 충족 여부는 ', highlight: '추가 확인', tail: '이 필요해요', tone: 'warning' }
  return { lead: swap ? `${swap} 교체 후에도 ` : '지금 구성은 ',
    highlight: performance.title === '일부 목표 미달' ? '일부 목표' : '목표', tail: '에 못 미쳐요', tone: 'warning' }
}
