import { useEffect, useState } from 'react'
import { priceInsightClient, type PriceHistory, type PriceInsight, type PriceInsightClient } from './priceInsightClient.ts'
import {
  formatChangeRate, formatKrw, formatKst, formatPriceRange, insightOffer, priceAssessment, priceHistoryView,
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
  const view = records && priceHistoryView(records.series)
  const noRecords = insight.state.status === 'ready' && !insight.state.value.latest && !records?.series.length
  return (
    <section className="price-insight" aria-label="가격 판단 및 이력">
      {insight.state.status === 'ready'
        ? <InsightBody insight={insight.state.value} history={records} view={view} />
        : <ReadNotice label="가격 판단" state={insight.state} retry={insight.retry} />}
      {history.state.status !== 'ready'
        ? <ReadNotice label="가격 이력" state={history.state} retry={history.retry} />
        : !noRecords && view && <PriceHistoryList view={view} />}
      <p className="muted price-insight__note">
        등록된 판매가 기록만 비교합니다. 구성에 쓰인 금액과 다를 수 있으며 배송비·할인·재고는 반영하지 않습니다.
      </p>
    </section>
  )
}

type HistoryView = ReturnType<typeof priceHistoryView>

function InsightBody({ insight, history, view }: {
  insight: PriceInsight; history: PriceHistory | null; view: HistoryView | null
}) {
  const assessment = priceAssessment(insight)
  const offer = insightOffer(insight.latest, history)
  // 이력과 판정은 따로 조회한다. 같은 판매 구성의 첫 행이 판정에 쓰인 관측일 때만 중복을 줄인다.
  const first = view && !view.chart && view.groups.length === 1 ? view.groups[0].points[0] : null
  const latestVisible = first && offer?.evidenceUrl && first.observedAt === insight.latest?.observedAt &&
    first.amountKrw === insight.latest.amountKrw
  return <>
    <div className="price-insight__summary" role="status">
      <h4 data-tone={assessment.tone}>{assessment.title}</h4>
      <p>{assessment.explanation}</p>
    </div>
    {insight.latest && <>
      {!latestVisible && <div className="price-insight__latest">
        <span>마지막 관측가</span>
        <strong>{formatKrw(insight.latest.amountKrw)}</strong>
        <time dateTime={insight.latest.observedAt}>{formatKst(insight.latest.observedAt, false)}</time>
        {offer?.evidenceUrl && <a href={offer.evidenceUrl} target="_blank" rel="noopener noreferrer">관측 근거</a>}
      </div>}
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
            <div><dt>기간 최저 · 최고</dt><dd>{formatPriceRange(insight.minKrw, insight.maxKrw)}</dd></div>
            <div><dt>7일 전 또는 이전 관측일 대비</dt><dd>{formatChangeRate(insight.changeRate7d)}</dd></div>
          </>}
          <div><dt>현재 가격 판단 기준</dt><dd>관측 {insight.minObservedDays}일 이상 · 마지막 관측 후 {insight.staleAfterDays}일 미만 ({insight.methodVersion})</dd></div>
        </dl>
      </details>
    </>}
  </>
}

function PriceHistoryList({ view }: { view: HistoryView }) {
  const { count, groups, chart } = view
  if (!groups.length) {
    return <p className="muted">{count > 0 ? `관측 ${count.toLocaleString('ko-KR')}건으로 그래프 표시 한도를 넘었습니다.`
      : '표시할 가격 관측 이력이 없습니다.'}</p>
  }
  return (
    <div className="price-insight__history">
      <h4>판매가 관측 이력 <span>{count.toLocaleString('ko-KR')}건</span></h4>
      {chart && <PriceHistoryChart geometry={chart} />}
      <ul>
        {groups.map((group, index) => <li key={group.key}>
          {chart && <span aria-hidden="true" style={{ color: LINE_COLORS[index % LINE_COLORS.length] }}>● </span>}
          <a href={group.sourceUrl} target="_blank" rel="noopener noreferrer">{group.label}</a>
          {chart
            ? <details>
              <summary>{group.count > 10 ? `전체 ${group.count}건 중 최근 10건` : `관측 기록 ${group.count}건`}</summary>
              <PriceRows group={group} />
            </details>
            : <PriceRows group={group} />}
        </li>)}
      </ul>
    </div>
  )
}

function PriceRows({ group }: { group: HistoryView['groups'][number] }) {
  return <table className="price-insight__rows" aria-label={`${group.label} 관측 기록`}>
    <thead><tr><th scope="col">관측 일시</th><th scope="col">판매가</th><th scope="col">출처</th></tr></thead>
    <tbody>
      {group.points.map(point => <tr key={point.observedAt}>
        <td><time dateTime={point.observedAt}>{formatKst(point.observedAt)}</time></td>
        <td>{formatKrw(point.amountKrw)}</td>
        <td><a href={point.evidenceUrl} target="_blank" rel="noopener noreferrer"
          aria-label={`${formatKst(point.observedAt)} ${formatKrw(point.amountKrw)} 관측 근거`}>근거</a></td>
      </tr>)}
    </tbody>
  </table>
}

function PriceHistoryChart({ geometry }: { geometry: NonNullable<HistoryView['chart']> }) {
  const range = formatPriceRange(geometry.minKrw, geometry.maxKrw)
  const summary = `${geometry.lines.length}개 판매 구성, ${formatKst(geometry.startUtc, false)}부터 ` +
    `${formatKst(geometry.endUtc, false)}까지 ${range}`
  return (
    <figure>
      <svg viewBox={`0 0 ${geometry.width} ${geometry.height}`} role="img" aria-label={`가격 관측 이력 · ${summary}`}>
        <rect x="0" y="0" width={geometry.width} height={geometry.height} fill="none" stroke="var(--border)" />
        {geometry.lines.map((line, index) => {
          const color = LINE_COLORS[index % LINE_COLORS.length]
          return <g key={line.key}>
            {line.segments.map((segment) => <polyline key={segment} points={segment} fill="none" stroke={color} strokeWidth="2" />)}
            {line.dots.map((dot, dotIndex) => <circle key={dotIndex} cx={dot.x} cy={dot.y} r="3" fill={color} />)}
          </g>
        })}
      </svg>
      <figcaption className="muted">
        {formatKst(geometry.startUtc, false)} ~ {formatKst(geometry.endUtc, false)} · {range}
        <br />한국 날짜 기준으로 관측이 없는 날은 선으로 잇지 않습니다.
      </figcaption>
    </figure>
  )
}
