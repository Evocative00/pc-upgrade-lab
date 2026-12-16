import type { CatalogCounts } from './recommendationProducts.ts'
import type { UpgradePartKind } from './upgradeRecommendation.ts'
import type { PlatformMatch } from './upgradePlatform.ts'

export type CandidateReview = CatalogCounts & Record<Exclude<PlatformMatch, 'MATCH'>, number> & {
  excluded: number
  noGain: number
  regression: number
  workloadRegression: number
  noProgress: number
  referenceOnly: number
  alternatives: number
  kept: number
  withinBudget: number
  lowestKrw: number | null
}

export function startReview(counts: CatalogCounts | undefined, loaded: number): CandidateReview {
  return {
    total: loaded, noPrice: 0, noScore: 0, invalidKit: 0, ...counts,
    UNKNOWN_PC: 0, CONFLICT_PC: 0, UNSUPPORTED_PC: 0, UNKNOWN_PRODUCT: 0, MISMATCH: 0,
    excluded: 0, noGain: 0, regression: 0, workloadRegression: 0, noProgress: 0, referenceOnly: 0, alternatives: 0,
    kept: 0, withinBudget: 0, lowestKrw: null,
  }
}

export function noCandidateReason(kind: UpgradePartKind, review: CandidateReview): string {
  const standard = kind === 'RAM' ? 'DDR 규격' : 'CPU 소켓'
  if (!review.total) return '조회된 상품 없음'
  if (review.referenceOnly === review.total) return '장착 모델 확인용 항목만 있습니다'
  if (review.CONFLICT_PC) return `내 PC의 ${standard} 정보가 서로 다릅니다`
  if (review.UNSUPPORTED_PC) return '데스크톱 교체 대상이 아닌 규격입니다'
  if (review.UNKNOWN_PC) return `내 PC의 ${standard} 확인 필요`
  if (review.excluded) return '제외한 제품 외에 남은 교체 후보 없음'
  if (review.regression) return '선택한 해상도에서 성능을 유지하는 교체 후보 없음'
  if (review.workloadRegression) return '선택한 작업의 성능이 낮아지는 제품을 제외했습니다'
  if (review.noProgress) return '목표를 채우는 제품 없음'
  if (review.noGain) return '현재 부품보다 충분히 개선되는 제품 없음'
  if (review.UNKNOWN_PRODUCT) return `상품의 ${standard} 확인 필요`
  if (review.invalidKit) return '메모리 모듈 구성 또는 판매 단위 확인 필요'
  if (review.noScore) return '선택한 용도의 성능 점수 부족'
  if (review.MISMATCH) return `현재 ${standard}에 맞는 상품 없음`
  return '비교 가능한 가격 없음'
}

export function reviewDetails(review: CandidateReview): string {
  const counts: [number, string][] = [
    [review.noPrice, '가격 미확인'], [review.noScore, '성능 자료 없음'], [review.invalidKit, '메모리 구성 미확인'],
    [review.UNKNOWN_PC, '내 PC 규격 미확인'], [review.CONFLICT_PC, '입력 규격 충돌'],
    [review.UNSUPPORTED_PC, '미지원 규격'], [review.UNKNOWN_PRODUCT, '상품 규격 미확인'],
    [review.MISMATCH, '규격 불일치'], [review.excluded, '호환 검사 후 제외'],
    [review.regression, '예상 FPS 하락'], [review.workloadRegression, '선택한 작업 성능 하락'],
    [review.noProgress, '부족한 작업 사양 개선 미확인'],
    [review.noGain, '개선 폭 부족'], [review.referenceOnly, '장착 모델 확인용'], [review.alternatives, '더 나은 대안 있음'],
  ]
  return counts.filter(([count]) => count > 0).map(([count, label]) => `${label} ${count}개`).join(' · ')
}
