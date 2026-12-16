import { isSpecificHardwareModel } from './benchmarkComparison.ts'
import { GAME_REQUIREMENTS } from './gameRequirements.ts'
import type { UpgradeGoal } from './plannerGoal.ts'
import { pcFacts } from './workloadEstimate.ts'
import { UPGRADE_PART_KINDS, UPGRADE_PART_LABEL, type UpgradeOptions, type UpgradePartKind, type UpgradePlan } from './upgradeRecommendation.ts'
import type { UpgradePlanState } from './useUpgradePlan.ts'

export type RecoveryAdvice = {
  title: string
  detail: string
  action: 'PC' | 'GOAL' | 'RETRY' | 'BOARD' | 'EXCLUDED' | 'KEEP' | 'DIAGNOSIS'
  preview?: boolean
}

const labels = (kinds: UpgradePartKind[]) => kinds.map(kind => UPGRADE_PART_LABEL[kind]).join('·')

// 품목이 여럿일 때는 사양 입력처럼 사용자가 먼저 고칠 수 있는 원인을 앞에 둔다.
// 가격 미확인과 규격 불일치가 섞인 경우에도 조회한 상품 전체가 불일치한다고 단정하지 않는다.
function blockedParts(kinds: UpgradePartKind[], options: UpgradeOptions, board: boolean): RecoveryAdvice | null {
  const rows = kinds.flatMap(kind => {
    const review = options.reviews[kind]
    return review && !review.kept ? [{ kind, review, productCount: review.total - review.referenceOnly }] : []
  })
  for (const { kind, review } of rows) {
    const spec = kind === 'CPU' ? 'CPU와 메인보드의 소켓' : '메모리와 메인보드의 DDR 규격'
    if (review.CONFLICT_PC || review.UNKNOWN_PC) return {
      title: review.CONFLICT_PC ? '입력한 부품 규격이 서로 다릅니다' : '현재 PC의 규격을 확인해 주세요',
      detail: `${spec}을 확인해야 기존 보드에 맞는 제품을 고를 수 있습니다.`, action: 'PC',
    }
    if (review.UNSUPPORTED_PC) return {
      title: '데스크톱 교체 대상에 해당하지 않습니다',
      detail: `${spec}이 데스크톱용으로 입력됐는지 확인해 주세요.`, action: 'PC',
    }
  }
  if (!rows.length) return null
  const missing = rows.filter(({ review, productCount }) => productCount === review.noPrice)
  if (missing.length) return {
    title: missing.some(({ productCount }) => !productCount) ? '비교할 상품 정보가 부족합니다' : '비교 가능한 가격이 없습니다',
    detail: `${labels(missing.map(row => row.kind))} 상품과 가격을 확인할 수 없습니다. 다시 조회해도 같다면 상품 정보가 갱신된 후 비교해 주세요.`,
    action: 'RETRY',
  }
  if (rows.some(({ review }) => review.excluded)) return {
    title: '제외한 제품 외에 교체 후보가 없습니다',
    detail: '호환성 검사에서 제외한 제품은 그대로 유지됩니다. PC 정보를 수정한 뒤 다시 비교해 주세요.', action: 'EXCLUDED',
  }
  if (board && rows.some(({ kind }) => kind === 'CPU')) return {
    title: '기존 보드에 맞는 교체 후보가 없습니다',
    detail: '현재 메인보드는 유지됩니다. 메인보드 교체 대안에서 CPU와 보드를 함께 바꿀 때의 비용과 메모리 재사용 여부를 비교할 수 있습니다.',
    action: 'BOARD', preview: true,
  }
  const mismatch = rows.find(({ review: r, productCount }) => r.MISMATCH && r.MISMATCH + r.noPrice + r.noScore === productCount)
  if (mismatch) return {
    title: `현재 ${mismatch.kind === 'RAM' ? 'DDR 규격' : 'CPU 소켓'}에 맞는 교체 후보가 없습니다`,
    detail: '현재 구성을 확인해 주세요. 규격이 맞지 않는 제품은 예산을 올려도 추천에 포함되지 않습니다.', action: 'PC',
  }
  const incomplete = rows.filter(({ review: r, productCount }) => r.noScore + r.invalidKit + r.UNKNOWN_PRODUCT + r.noPrice === productCount)
  if (incomplete.length) return {
    title: '상품의 제원이나 성능 자료가 부족합니다',
    detail: `${labels(incomplete.map(row => row.kind))} 후보를 같은 기준으로 비교할 자료가 부족합니다. 추정할 수 없는 제품은 제외했습니다.`,
    action: 'RETRY',
  }
  return null
}

export function recoveryAdvice(targets: UpgradePlanState['targets'], options: UpgradeOptions, plan: UpgradePlan,
  goal: UpgradeGoal, board: boolean, compareMore: boolean): RecoveryAdvice | null {
  const changes = plan.items.some(item => item.choice)
  const unresolved = plan.items.filter(item => item.target.needed === true && item.meets !== true).map(item => item.kind)
  const missing = UPGRADE_PART_KINDS.filter(kind => targets[kind]?.needed === null && targets[kind]?.applicable !== false)
  if (plan.custom || (changes && plan.gameVerdict === 'PASS')) return null
  if (!unresolved.length && changes && !plan.gameVerdict && !missing.length) return null

  if (targets.CPU?.frameCpuStatus === 'MISSING_CPU_DATA' && options.gameContext) {
    const cpus = options.gameContext.parts.filter(part => part.type === 'CPU')
    if (cpus.length !== 1 || cpus[0].quantity !== 1 || !cpus[0].displayName.trim() || !isSpecificHardwareModel(cpus[0].displayName)) {
      return { title: 'CPU 정보를 확인해 주세요', detail: '내 PC에서 CPU 모델명과 수량을 확인해 주세요. 데스크톱 CPU 한 개를 기준으로 계산합니다.', action: 'PC' }
    }
    return { title: 'CPU의 예상 한계를 확인할 수 없습니다',
      detail: '입력한 CPU는 성능 자료가 없거나 추정 범위를 벗어납니다. 진단에서 게임별 판정 근거를 확인해 주세요.', action: 'DIAGNOSIS' }
  }

  // 사양 자료가 충분하면 FPS 미확인을 이유로 검토한 CPU 후보가 없어도 현재 소켓 수정을 요구하지 않는다.
  const fpsOnly = missing.length > 0 && missing.every(kind => targets[kind]?.reviewForFps)
  const kinds = unresolved.length ? unresolved : missing.length ? missing.filter(kind => !fpsOnly || kind !== 'CPU')
    : plan.items.map(item => item.kind)
  const blocked = blockedParts(kinds, options, board)
  if (blocked?.action === 'PC' || blocked?.action === 'EXCLUDED') return blocked
  if (missing.length) {
    // 공식 예시가 제품군이거나 추정 범위 밖이면 PC 정보를 입력해도 재판정이 불가능할 수 있다.
    const facts = options.gameContext ? pcFacts(options.gameContext.parts) : null
    const modelSpecificVram = goal.games.some(name => Object.hasOwn(GAME_REQUIREMENTS, name) &&
      GAME_REQUIREMENTS[name].recommended.gpuVramGiBByModel)
    const incomplete = missing.filter(kind => !facts || (kind === 'RAM' ? facts.ramGiB === null
      : kind === 'CPU' ? !facts.cpuModel : !facts.gpuModel && !facts.gpuRelative ||
        ((targets.GPU?.minVramGiB != null || modelSpecificVram) && facts.vramGiB === null)))
    if (incomplete.length) return {
      title: '목표 충족 확인 필요',
      detail: `내 PC에서 확인할 항목 · ${incomplete.map(kind => kind === 'RAM' ? '메모리 모듈별 용량과 개수'
        : kind === 'GPU' ? '그래픽카드 모델명과 VRAM 용량' : goal.purpose === 'GAME' ? 'CPU 모델명' : 'CPU 코어 수').join(', ')}`,
      action: 'PC',
    }
    if (goal.purpose === 'GAME' && !fpsOnly) return {
      title: '목표 충족 확인 필요',
      detail: `${labels(missing)}의 게임 권장 사양과 비교하기 어렵습니다. 진단에서 게임별 판정 근거를 확인해 주세요.`,
      action: 'DIAGNOSIS',
    }
  }
  if (blocked) return blocked
  if (compareMore && !changes && !unresolved.length) return {
    title: '지금 조건에서는 추가 교체를 권하지 않습니다',
    detail: '현재 PC가 사양 기준을 충족하며, 예산 안에서 효과를 확인할 수 있는 교체안이 없습니다.', action: 'KEEP',
  }
  if (unresolved.length || plan.gameVerdict === 'FAIL' || plan.gameVerdict === 'UNKNOWN' || targets.GPU?.uncertain?.length) {
    const solved = Math.max(0, options.neededCount - unresolved.length)
    const remaining = labels(unresolved)
    const detail = goal.purpose === 'GAME'
      ? '목표 FPS나 해상도를 조정해 다시 비교할 수 있습니다.'
      : goal.programs.includes('Premiere Pro') ? '편집 해상도와 작업 규모를 확인해 주세요.'
        : '선택한 프로그램과 작업에 필요한 사양을 확인해 주세요.'
    return {
      title: solved && remaining ? `부족한 부품 ${options.neededCount}개 중 ${solved}개 해결 · ${remaining} 미달`
        : remaining ? `${remaining} 목표를 아직 충족하지 못했습니다` : '선택한 게임의 목표 FPS를 확인해 주세요',
      detail, action: 'GOAL', preview: unresolved.length > 0 || fpsOnly || !!targets.GPU?.uncertain?.length,
    }
  }
  if (!changes) return {
    title: '지금 조건에 맞는 교체 후보가 없습니다',
    detail: '예산과 사용 목적을 확인하거나 현재 구성을 유지해 주세요.', action: 'GOAL',
  }
  return null
}
