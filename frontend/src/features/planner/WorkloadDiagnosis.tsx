import type { PartInput } from '../pc-scan/types.ts'
import type { VideoResolution, Workload } from './plannerGoal.ts'
import { WORKLOAD_SOURCES, type WorkloadSourceKind } from './workloadData.ts'
import { diagnoseProgram, type Verdict } from './workloadEstimate.ts'
import { primaryGpu } from './primaryGpu.ts'

const STATUS: Record<Verdict, string> = { PASS: '충족', FAIL: '부족', UNKNOWN: '추가 확인 필요' }
const CHECK_STATUS: Record<Verdict, string> = { PASS: '충족', FAIL: '부족', UNKNOWN: '확인 불가' }
const WORKLOAD_TEXT: Record<Workload, string> = { LIGHT: '가벼움', MEDIUM: '보통', HEAVY: '무거움' }
const SOURCE_KIND: Record<WorkloadSourceKind, string> = {
  OFFICIAL: '제작사 공식', SECONDARY: '공식 안내 재인용', REVIEW: '전문 업체 가이드', BENCHMARK_DB: '공개 벤치마크',
}

export function WorkloadDiagnosis({ programs, parts, workload, videoResolution }: {
  programs: string[]; parts: PartInput[]; workload: Workload; videoResolution: VideoResolution
}) {
  return <section className="planner-card" aria-labelledby="planner-workload-diagnosis">
    <h2 id="planner-workload-diagnosis">작업별 진단</h2>
    {parts.filter((part) => part.type === 'GPU').length > 1 &&
      <p className="planner-caveat">성능과 VRAM 비교에 사용한 그래픽카드 · {primaryGpu(parts)?.displayName ?? '미확인'}</p>}
    <div className="planner-game-list">
      {programs.map((program) => {
        const result = diagnoseProgram(program, parts, workload, videoResolution)
        if (!result) return <article className="planner-game" key={program}>
          <h3>{program}</h3><p className="muted">요구 사양 자료가 없어 판단하지 않습니다.</p>
        </article>
        const { profile, target } = result
        const basis = profile.byResolution ? '선택한 편집 해상도'
          : profile.comfortable ? `작업 규모 ${WORKLOAD_TEXT[workload]}` : '일반 권장 사양'
        const short = target.checks.filter((check) => check.verdict === 'FAIL').map((check) => check.item)
        const unknown = target.checks.filter((check) => check.verdict === 'UNKNOWN').map((check) => check.item)
        return <article className="planner-game" key={program}>
          <div className="planner-card-head"><h3>{program}</h3>
            <span className={`planner-verdict planner-verdict--${target.verdict.toLowerCase()}`}>{target.level} {STATUS[target.verdict]}</span></div>
          <p className="planner-caveat">{basis} 기준 · {target.checks.map((check) => `${check.item} ${check.required}`).join(' · ')}</p>
          {short.length > 0 && <p className="planner-short">부족 · {short.join(', ')}</p>}
          {unknown.length > 0 && <p className="planner-warning">확인 필요 · {unknown.join(', ')}</p>}
          <div className="planner-frame-estimate">
            <h4>예상 성능 <small>추정</small></h4>
            <div className="planner-internal-tier-grid">
              {result.estimates.map((estimate) => <div className="planner-internal-tier" key={estimate.title}>
                <strong>{estimate.title}</strong>
                <span className="planner-frame-value">{estimate.value}</span>
              </div>)}
            </div>
          </div>
          <details className="planner-details">
            <summary>사양 비교 자세히 보기</summary>
            <div className="planner-tier-grid">
              {result.levels.map((level) => <div className="planner-tier" key={level.level}>
                <div className="planner-tier-head"><div><h4>{level.level}{level === target && ' · 추천 기준'}</h4></div>
                  <span className={`planner-verdict planner-verdict--${level.verdict.toLowerCase()}`}>{STATUS[level.verdict]}</span>
                </div>
                <div className="planner-requirement-list">
                  {level.checks.map((check) => <div className="planner-requirement-row" key={check.item}>
                    <strong>{check.item}</strong><span>기준: {check.required}<br />내 PC: {check.actual}</span>
                    <div><span className={`planner-verdict planner-verdict--${check.verdict.toLowerCase()}`}>
                      {CHECK_STATUS[check.verdict]}</span></div>
                  </div>)}
                </div>
              </div>)}
            </div>
            <ul className="planner-detail-notes">
              {result.estimates.map((estimate) => <li key={estimate.title}>{estimate.title}: {estimate.detail}</li>)}
              <li>핵심 부품: {result.profile.keyParts}</li>
            </ul>
            <p className="planner-source">근거: {result.profile.sourceIds.map((id, index) => <span key={id}>{index > 0 && ' · '}
              <a href={WORKLOAD_SOURCES[id].url} target="_blank" rel="noopener noreferrer">{WORKLOAD_SOURCES[id].name}</a>
              {' '}({SOURCE_KIND[WORKLOAD_SOURCES[id].kind]})</span>)}</p>
          </details>
        </article>
      })}
    </div>
  </section>
}
