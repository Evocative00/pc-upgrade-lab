import type { PriceHistory, PriceHistorySeries, PriceInsight, PriceVerdict, PriceVerdictReason } from './priceInsightClient.ts'

const VERDICT_LABELS: Record<PriceVerdict, string> = {
  GOOD_PRICE: '좋은 가격',
  FAIR: '평소와 비슷한 가격',
  WAIT: '높은 가격',
  INSUFFICIENT_DATA: '자료 부족',
}

export function reasonText(insight: PriceInsight): string {
  const reasons: Record<PriceVerdictReason, string> = {
    NO_OBSERVATION: '등록된 판매가 관측이 없습니다.',
    TOO_FEW_DAYS: `비교할 관측일이 ${insight.observedDayCount}일뿐이라 가격 수준을 판단하지 않습니다. ` +
      `${insight.minComparableDays}일 이상 관측하면 기록끼리 비교할 수 있습니다.`,
    BELOW_MEDIAN: '마지막 관측가는 비교 기간 중앙값보다 3% 이상 낮았습니다.',
    NEAR_PERIOD_LOW: '마지막 관측가는 비교 기간 최저가에 가까웠습니다.',
    ABOVE_MEDIAN: '마지막 관측가는 비교 기간 중앙값보다 5% 이상 높았습니다.',
    WITHIN_RANGE: '마지막 관측가는 비교 기간의 일반적인 범위 안에 있었습니다.',
  }
  return reasons[insight.reason]
}

/** 과거 관측값의 비교와 지금 가격 수준을 안내할 수 있는지를 분리한다. */
export function priceAssessment(insight: PriceInsight) {
  if (!insight.latest || insight.verdict === 'INSUFFICIENT_DATA') {
    return { title: insight.latest ? '가격 비교 자료 부족' : '관측 기록 없음',
      tone: 'neutral', explanation: reasonText(insight), historicalReason: null }
  }
  const days = Math.max(0, Math.floor((Date.parse(insight.analyzedAt) - Date.parse(insight.latest.observedAt)) / DAY_MS))
  const limits: string[] = []
  if (insight.stale || days >= insight.staleAfterDays) {
    limits.push(`마지막 관측 ${days}일 전 (최신 기준 ${insight.staleAfterDays}일 미만)`)
  }
  if (insight.lowConfidence || insight.observedDayCount < insight.minObservedDays) {
    limits.push(`관측 ${insight.observedDayCount}일 (필요 ${insight.minObservedDays}일)`)
  }
  if (limits.length) {
    return { title: '현재 가격 판단 보류', tone: 'neutral',
      explanation: limits.join(' · '), historicalReason: reasonText(insight) }
  }
  return { title: VERDICT_LABELS[insight.verdict], tone: insight.verdict,
    explanation: reasonText(insight), historicalReason: null }
}

const krw = new Intl.NumberFormat('ko-KR')
export const formatKrw = (amount: number | null) => amount === null ? '미확인' : `${krw.format(amount)}원`

export function formatPriceRange(min: number | null, max: number | null): string {
  return min === max ? formatKrw(min) : `${formatKrw(min)} ~ ${formatKrw(max)}`
}

/** 원본 UTC 시각을 한국 시간으로 표시한다. */
export function formatKst(utc: string, withTime = true): string {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const } : {}),
  }).formatToParts(new Date(utc))
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  const date = `${get('year')}-${get('month')}-${get('day')}`
  return withTime ? `${date} ${get('hour')}:${get('minute')} KST` : date
}

export function formatChangeRate(rate: number | null): string {
  if (rate === null) return '비교 불가'
  // 음수도 0에서 먼 쪽으로 반올림해 -3.45%가 -3.4%로 줄어들지 않게 한다.
  const percent = Math.sign(rate) * Math.round(Math.abs(rate) * 1000) / 10
  return `${percent > 0 ? '+' : ''}${percent}%`
}

export function saleConfigurationLabel(series: PriceHistorySeries): string {
  const unit = series.saleUnit === 'RAM_KIT' ? ` · ${series.moduleCount}개 모듈 키트` : ''
  return `${series.sourceName} ${series.externalId} · ${series.saleSku}${unit}`
}

/** 판정에 쓰인 정확한 관측만 이력에서 찾아 판매 단위와 출처 링크를 붙인다. */
export function insightOffer(latest: PriceInsight['latest'], history: PriceHistory | null) {
  if (!latest) return null
  for (const series of history?.series ?? []) {
    if (series.sourceName !== latest.sourceName || series.externalId !== latest.externalId || series.saleSku !== latest.saleSku) continue
    const point = series.points.find((candidate) =>
      candidate.observedAt === latest.observedAt && candidate.amountKrw === latest.amountKrw)
    if (point) return { label: saleConfigurationLabel(series), evidenceUrl: point.evidenceUrl }
  }
  return { label: `${latest.sourceName} ${latest.externalId} · ${latest.saleSku}`, evidenceUrl: null }
}

export type ChartLine = { key: string; label: string; segments: string[]; dots: { x: number; y: number }[] }
export type ChartGeometry = {
  width: number; height: number; lines: ChartLine[]
  minKrw: number; maxKrw: number; startUtc: string; endUtc: string
}

const DAY_MS = 86_400_000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const MAX_CHART_POINTS = 5_000
const INLINE_RECORD_LIMIT = 3

function seriesKey(item: PriceHistorySeries) {
  return JSON.stringify([item.sourceName, item.externalId, item.sourceUrl, item.saleSku, item.saleUnit, item.moduleCount])
}

/** 전체 이력 건수로 표시 방식을 정한다. 가격 판단의 비교 기간이나 고유 관측일 수와는 별개다. */
export function priceHistoryView(series: PriceHistorySeries[]) {
  const count = series.reduce((sum, item) => sum + item.points.length, 0)
  if (!count || count > MAX_CHART_POINTS) return { count, groups: [], chart: null }
  const groups = series.map(item => ({
    key: seriesKey(item),
    label: saleConfigurationLabel(item),
    sourceUrl: item.sourceUrl,
    count: item.points.length,
    points: [...item.points].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt)).slice(0, 10),
  }))
  return { count, groups, chart: count <= INLINE_RECORD_LIMIT ? null : chartGeometry(series) }
}

/**
 * 판매 구성별 선을 만든다. 표시하는 한국 날짜에 관측이 없는 날이 끼면 선을 끊는다.
 * 관측이 없거나 화면에 그릴 수 있는 점 수를 넘으면 null이다.
 */
export function chartGeometry(series: PriceHistorySeries[], width = 560, height = 180, padding = 16): ChartGeometry | null {
  const count = series.reduce((sum, item) => sum + item.points.length, 0)
  if (count === 0 || count > MAX_CHART_POINTS) return null
  let start = Infinity, end = -Infinity, low = Infinity, high = -Infinity
  for (const { points } of series) for (const point of points) {
    const time = Date.parse(point.observedAt)
    start = Math.min(start, time)
    end = Math.max(end, time)
    low = Math.min(low, point.amountKrw)
    high = Math.max(high, point.amountKrw)
  }
  const spanX = Math.max(end - start, DAY_MS)
  const spanY = Math.max(high - low, Math.max(1, Math.round(high * 0.02)))
  const x = (time: number) => Math.round((padding + (time - start) / spanX * (width - padding * 2)) * 10) / 10
  const y = (amount: number) => Math.round((height - padding - (amount - low) / spanY * (height - padding * 2)) * 10) / 10
  const lines = series.map((item) => {
    const points = [...item.points].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt))
    const segments: string[] = []
    let current: string[] = []
    let previousDay: number | null = null
    for (const point of points) {
      const time = Date.parse(point.observedAt)
      const day = Math.floor((time + KST_OFFSET_MS) / DAY_MS)
      if (previousDay !== null && day - previousDay > 1) {
        if (current.length > 1) segments.push(current.join(' '))
        current = []
      }
      current.push(`${x(time)},${y(point.amountKrw)}`)
      previousDay = day
    }
    if (current.length > 1) segments.push(current.join(' '))
    return {
      key: seriesKey(item),
      label: saleConfigurationLabel(item),
      segments,
      dots: points.map((point) => ({ x: x(Date.parse(point.observedAt)), y: y(point.amountKrw) })),
    }
  })
  return { width, height, lines, minKrw: low, maxKrw: high,
    startUtc: new Date(start).toISOString(), endUtc: new Date(end).toISOString() }
}
