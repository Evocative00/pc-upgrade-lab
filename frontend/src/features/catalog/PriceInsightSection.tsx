import { useEffect, useState } from 'react'
import { priceInsightClient, type PriceHistory, type PriceInsight, type PriceInsightClient } from './priceInsightClient.ts'
import {
  chartGeometry, formatChangeRate, formatKrw, formatKst, insightOffer, priceAssessment, saleConfigurationLabel,
} from './priceInsightPresentation.ts'
import './price-insight.css'

type ReadState<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; value: T }

const LINE_COLORS = ['var(--accent)', 'var(--linked)', 'var(--manual)', 'var(--detected)']

// 판정과 전체 이력은 독립적으로 표시하고 실패한 요청만 다시 보낸다.
function usePriceRead<T>(productId: string, read: (id: string, signal?: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<ReadState<T>>({ status: 'loading' })
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void read(productId, controller.signal).then(value => {
      if (!controller.signal.aborted) setState({ status: 'ready', value })
    }, error => {
      if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : '' })
    })
    return () => controller.abort()
  }, [productId, read, reload])
  function retry() {
    setState({ status: 'loading' })
    setReload(value => value + 1)
  }
  return { state, retry }
}

function ReadNotice({ label, state, retry }: {
  label: string
  state: Exclude<ReadState<unknown>, { status: 'ready' }>
  retry: () => void
}) {
  if (state.status === 'loading') return <p className="muted" role="status">{label} 불러오는 중…</p>
  return <div className="price-insight__error">
    <p role="alert" className="error">{label} 조회 실패. {state.message}</p>
    <button type="button" className="link-button" onClick={retry}>{label} 다시 조회</button>
  </div>
}

/** 호출하는 화면에서 key={product.id}로 선택한 제품의 상태와 요청을 함께 교체한다. */
export function PriceInsightSection({ productId, client = priceInsightClient }: {
  productId: string
  client?: PriceInsightClient
}) {
  const insight = usePriceRead(productId, client.insight)
  const history = usePriceRead(productId, client.history)
  const records = history.state.status === 'ready' ? history.state.value : null
  const noRecords = insight.state.status === 'ready' && !insight.state.value.latest && !records?.series.length
  return (
    <section className="price-insight" aria-label="가격 판단 및 이력">
      {insight.state.status === 'ready'
        ? <InsightBody insight={insight.state.value} history={records} />
        : <ReadNotice label="가격 판단" state={insight.state} retry={insight.retry} />}
      {history.state.status !== 'ready'
        ? <ReadNotice label="가격 이력" state={history.state} retry={history.retry} />
        : !noRecords && <PriceHistoryChart history={history.state.value} />}
      <p className="muted price-insight__note">
        등록된 판매가 기록만 비교합니다. 구성에 쓰인 금액과 다를 수 있으며 배송비·할인·재고는 반영하지 않습니다.
      </p>
    </section>
  )
}

function InsightBody({ insight, history }: { insight: PriceInsight; history: PriceHistory | null }) {
  const assessment = priceAssessment(insight)
  const offer = insightOffer(insight.latest, history)
  return <>
    <div className="price-insight__summary" role="status">
      <h4 data-tone={assessment.tone}>{assessment.title}</h4>
      <p>{assessment.explanation}</p>
    </div>
    {insight.latest && <>
      <div className="price-insight__latest">
        <span>마지막 관측가</span>
        <strong>{formatKrw(insight.latest.amountKrw)}</strong>
        <time dateTime={insight.latest.observedAt}>{formatKst(insight.latest.observedAt, false)}</time>
        {offer?.evidenceUrl && <a href={offer.evidenceUrl} target="_blank" rel="noopener noreferrer">관측 근거</a>}
      </div>
      <details className="price-insight__basis">
        <summary>비교 기준 및 관측 자료</summary>
        {assessment.historicalReason && <p>{assessment.historicalReason}</p>}
        <dl className="catalog-specs">
          {offer && <div><dt>비교한 판매 구성</dt><dd>{offer.label}</dd></div>}
          <div><dt>마지막 관측</dt><dd>{formatKst(insight.latest.observedAt)}</dd></div>
          <div><dt>비교 기간</dt><dd>{formatKst(insight.windowStart, false)} ~ {formatKst(insight.windowEnd, false)}</dd></div>
          <div><dt>관측일 (UTC) / 관측 수</dt><dd>{insight.observedDayCount}일 / {insight.sampleCount}건</dd></div>
          {insight.observedDayCount >= insight.minComparableDays && <>
            <div><dt>기간 중앙값</dt><dd>{formatKrw(insight.medianKrw)}</dd></div>
            <div><dt>기간 최저 · 최고</dt><dd>{formatKrw(insight.minKrw)} · {formatKrw(insight.maxKrw)}</dd></div>
            <div><dt>7일 전 또는 이전 관측일 대비</dt><dd>{formatChangeRate(insight.changeRate7d)}</dd></div>
          </>}
          <div><dt>현재 가격 판단 기준</dt><dd>관측 {insight.minObservedDays}일 이상 · 마지막 관측 후 {insight.staleAfterDays}일 미만 ({insight.methodVersion})</dd></div>
        </dl>
      </details>
    </>}
  </>
}

export function PriceHistoryChart({ history }: { history: PriceHistory }) {
  const geometry = chartGeometry(history.series)
  if (!geometry) {
    const count = history.series.reduce((sum, series) => sum + series.points.length, 0)
    return <p className="muted">{count > 0 ? `관측 ${count.toLocaleString('ko-KR')}건으로 그래프 표시 한도를 넘었습니다.`
      : '표시할 가격 관측 이력이 없습니다.'}</p>
  }
  const summary = `${history.series.length}개 판매 구성, ${formatKst(geometry.startUtc, false)}부터 ` +
    `${formatKst(geometry.endUtc, false)}까지 ${formatKrw(geometry.minKrw)}~${formatKrw(geometry.maxKrw)}`
  const single = history.series.length === 1 && history.series[0].points.length === 1
  return (
    <figure className="price-insight__chart">
      <h4>판매가 관측 이력</h4>
      {!single && <svg viewBox={`0 0 ${geometry.width} ${geometry.height}`} role="img" aria-label={`가격 관측 이력 · ${summary}`}>
        <rect x="0" y="0" width={geometry.width} height={geometry.height} fill="none" stroke="var(--border)" />
        {geometry.lines.map((line, index) => {
          const color = LINE_COLORS[index % LINE_COLORS.length]
          return <g key={line.key}>
            {line.segments.map((segment) => <polyline key={segment} points={segment} fill="none" stroke={color} strokeWidth="2" />)}
            {line.dots.map((dot, dotIndex) => <circle key={dotIndex} cx={dot.x} cy={dot.y} r="3" fill={color} />)}
          </g>
        })}
      </svg>}
      <figcaption className="muted">
        {!single && <p>
          {formatKst(geometry.startUtc, false)} ~ {formatKst(geometry.endUtc, false)} · {formatKrw(geometry.minKrw)} ~ {formatKrw(geometry.maxKrw)}
          <br />한국 날짜 기준으로 관측이 없는 날은 선으로 잇지 않습니다.
        </p>}
        <ul>
          {history.series.map((series, index) => <li key={geometry.lines[index].key}>
            {!single && <span aria-hidden="true" style={{ color: LINE_COLORS[index % LINE_COLORS.length] }}>● </span>}
            <a href={series.sourceUrl} target="_blank" rel="noopener noreferrer">{saleConfigurationLabel(series)}</a>
            <details open={single}>
              <summary>{series.points.length > 10 ? `전체 ${series.points.length}건 중 최근 10건` : `관측 기록 ${series.points.length}건`}</summary>
              {[...series.points].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt)).slice(0, 10)
                .map(point => <div className="price-insight__point" key={point.observedAt}>
                  <time dateTime={point.observedAt}>{formatKst(point.observedAt)}</time>
                  <span>{formatKrw(point.amountKrw)}</span>
                  <a href={point.evidenceUrl} target="_blank" rel="noopener noreferrer"
                    aria-label={`${formatKst(point.observedAt)} ${formatKrw(point.amountKrw)} 관측 근거`}>근거</a>
                </div>)}
            </details>
          </li>)}
        </ul>
      </figcaption>
    </figure>
  )
}
