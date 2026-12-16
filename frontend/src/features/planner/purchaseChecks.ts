import type { CompatibilityGuide, GuideItem } from '../builder/compatibilityGuide.ts'
import type { PartType } from '../pc-scan/types.ts'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import type { UpgradePlan } from './upgradeRecommendation.ts'

/** 충돌과 확인 항목은 서로 섞지 않는다. 같은 단계 안에서만 교체 부품 관련 안내를 먼저 보여 준다. */
export function purchaseGuide(guide: CompatibilityGuide, plan: UpgradePlan): CompatibilityGuide {
  const replaced = new Set<PartType>(plan.items.filter(item => item.choice).map(item => item.kind))
  if (!replaced.size) return guide
  const rank = (item: GuideItem) => item.types.some(type => replaced.has(type)) ? 0 : 1
  const prioritize = (items: GuideItem[]) => items.toSorted((a, b) => rank(a) - rank(b))
  const conflicts = prioritize(guide.conflicts)
  const actions = prioritize(guide.actions)
  const first = conflicts[0] ?? actions[0]
  if (!first) return guide
  return { ...guide, conflicts, actions, summary: { ...guide.summary, detail: first.message } }
}

function checkLabel(item: GuideItem): string {
  const code = item.checks[0].code
  if (code.startsWith('GPU_CASE_')) return '그래픽카드 장착 공간'
  if (code.startsWith('PSU_CASE_')) return code === 'PSU_CASE_FORM' ? '파워 장착 규격' : '파워 장착 공간'
  if (code === 'GPU_PSU_WATTAGE') return '파워 정격 출력'
  if (code === 'GPU_PSU_CONNECTORS') return '보조전원 배선'
  if (code === 'GPU_PSU_CABLE_POWER') return '보조전원 허용 출력'
  if (code === 'CPU_SOCKET') return 'CPU 소켓'
  if (code === 'CPU_BIOS') return 'BIOS 버전'
  if (code === 'CPU_MANUFACTURER_SUPPORT') return '메인보드 CPU 지원'
  if (code === 'RAM_SLOT_COUNT') return 'RAM 슬롯 수'
  if (code.endsWith('_RAM_CAPACITY')) return 'RAM 지원 용량'
  if (/^(CPU|MOTHERBOARD)_RAM_TYPE_/.test(code)) return 'RAM 종류'
  if (/^(MOTHERBOARD_RAM_FORM|RAM_MODULE_FEATURES)_/.test(code)) return 'RAM 규격'
  return item.types.map(type => getPartTypeInfo(type).label).join('·') || item.message
}

/** 건수는 원문 개수가 아닌 보고서와 같은 조치 단위다. 미입력·자료 공백은 별개로 유지한다. */
export function purchasePreview(guide: CompatibilityGuide) {
  const { actions, conflicts, summary } = guide
  if (conflicts.length || !actions.length) return { title: summary.title, hint: summary.detail, link: '상세 보기' }
  const labels = [...new Set(actions.map(checkLabel))]
  const hint = labels.slice(0, 2).join(' · ') + (labels.length > 2 ? ' 등' : '')
  return { title: '구매 전 확인', hint, link: `${actions.length}건 보기` }
}
