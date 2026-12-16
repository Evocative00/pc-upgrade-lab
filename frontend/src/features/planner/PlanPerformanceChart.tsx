import { comparisonScale, type ComparisonMetric } from './planComparison.ts'
import type { PlanPerformance } from './planPerformance.ts'
import './plan-performance-chart.css'

type Selection = {
  metrics: ComparisonMetric[]
  onMetric: (key: string) => void
}

export function PlanMetricPicker({ metric, metrics, onMetric, label }: Selection & { metric: ComparisonMetric; label: string }) {
  return metrics.length > 1
    ? <select value={metric.key} aria-label={label} onChange={event => onMetric(event.target.value)}>
      {metrics.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
    </select>
    : <b>{metric.label}</b>
}

type Props = Selection & {
  metric?: ComparisonMetric
  performance: PlanPerformance
  targetFps: number
  scope?: string
}

function MetricValues({ metric, targetFps }: { metric: ComparisonMetric; targetFps: number }) {
  const scale = comparisonScale(metric, targetFps)
  if (!scale) return <div className="plan-chart-text">
    <div><span>현재</span><b>{metric.before}</b></div>
    <div><span>교체 후</span><b>{metric.after}</b></div>
    {metric.game && <span>목표 {targetFps} FPS</span>}
  </div>

  const percent = (value: number) => `${100 * value / scale.limit}%`
  return <div className="plan-chart-tracks">
    {(['before', 'after'] as const).map(key => {
      const { low, high } = scale[key]
      return <div key={key} className="plan-chart-row">
        <span>{key === 'before' ? '현재' : '교체 후'}</span>
        <div className="plan-chart-track">
          <span aria-hidden="true" style={{ width: percent(high) }}>
            <span style={{ width: `${100 * (high - low) / high}%` }} />
          </span>
          {key === 'before' && scale.target !== null &&
            <span className="plan-chart-target" style={{ left: percent(scale.target) }}>목표 {scale.target} FPS</span>}
        </div>
        <b>{metric.game
          ? <><span className="visually-hidden">{metric[key]}</span>
            <span aria-hidden="true">{low}–{high} <small>FPS</small></span></>
          : metric[key]}</b>
      </div>
    })}
  </div>
}

function estimateBasis(metric: ComparisonMetric, key: 'before' | 'after') {
  if (!metric.game) return key === 'before' ? metric.beforeDetail : metric.detail
  const frame = key === 'before' ? metric.beforeFrame : metric.afterFrame
  return [frame?.reason, frame?.cpuNote].filter(Boolean).join(' ')
}

function ChartHeading({ metric, performance, scope }: Pick<Props, 'metric' | 'performance' | 'scope'>) {
  const title = metric?.game ? '예상 프레임' : metric?.seconds ? '예상 소요 시간' : '예상 성능'
  const heading = <span className="plan-chart-title">
    <b>{scope && `${scope} · `}{title}</b>
    <span className={`plan-chart-status is-${performance.tone}`}>
      {performance.tone === 'good' && <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="10" cy="10" r="8" /><path d="m6.5 10 2.3 2.3 4.8-5" />
      </svg>}
      <span className="visually-hidden">전체 목표 </span>{performance.title}
    </span>
  </span>
  const before = metric && estimateBasis(metric, 'before')
  const after = metric && estimateBasis(metric, 'after')
  const positive = performance.tone === 'good'
  if (!positive && !before && !after) return heading
  return <details className="plan-chart-basis">
    <summary>{heading}<span className="visually-hidden">판정 근거</span></summary>
    {positive && <p>{performance.detail}</p>}
    {metric?.game && metric.detail && <p>{metric.detail}</p>}
    {before && before !== after && <p>현재 · {before}</p>}
    {after && <p>{before !== after && '교체 후 · '}{after}</p>}
  </details>
}

/** 선택한 지표의 비교와 모든 게임·프로그램의 종합 판정을 구분한다. */
export function PlanPerformanceChart({ metric, metrics, onMetric, performance, targetFps, scope }: Props) {
  const note = metric?.verdict === 'BELOW' ? '이 화질에서는 목표 미달'
    : metric?.verdict === 'BORDERLINE' ? '이 화질에서는 목표 경계'
      : metric?.game && !metric.verdict ? '이 화질의 목표 달성 여부 미확인' : ''
  return <section className="plan-performance-chart" aria-label="예상 성능">
    <ChartHeading metric={metric} performance={performance} scope={scope} />
    {metric && <>
      <div className="plan-chart-criterion">
        <PlanMetricPicker metric={metric} metrics={metrics} onMetric={onMetric} label="예상 성능 비교 기준" />
        {metric.cpuLimited && <span>CPU 한계 반영</span>}
        {metric.seconds && <span>짧을수록 좋음</span>}
      </div>
      <MetricValues metric={metric} targetFps={targetFps} />
      {note && <p className="plan-chart-warning">{note}</p>}
    </>}
    {performance.tone !== 'good' && <p className="plan-chart-detail">{performance.detail}</p>}
  </section>
}
