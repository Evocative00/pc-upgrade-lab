import type { ReactNode } from 'react'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import type { PartType } from '../pc-scan/types.ts'
import type { CompatibilityGuide, GuideItem } from './compatibilityGuide.ts'

type Props = {
  guide: CompatibilityGuide
  renderItemAction?: (item: GuideItem, kind: 'conflict' | 'action' | 'waiting') => ReactNode
  onLinkParts?: () => void
  onRetry?: () => void
  children?: ReactNode
}

const partNames = (parts: PartType[]) => parts.map(type => getPartTypeInfo(type).label).join(' · ')

function CheckDetails({ guide }: Pick<Props, 'guide'>) {
  const { checks, scope: { missing, unlinked }, displayStatus, references } = guide
  const groups = new Map([
    ['비호환', checks.filter(check => check.status === 'INCOMPATIBLE')],
    ['확인 필요', checks.filter(check => displayStatus(check) === 'NEEDS_CHECK')],
    ['입력 대기', checks.filter(check => displayStatus(check) === 'WAITING')],
    ['제조사 자료 미확인', checks.filter(check => displayStatus(check) === 'INFO')],
    ['검사 통과', checks.filter(check => check.status === 'COMPATIBLE')],
  ])
  return <details className="compat-report__details">
    <summary>검사 내역 {checks.length}개
      {!!references.length && <span> · 미확인 자료 포함</span>}
    </summary>
    <div className="compat-report__record">
      {!!unlinked.length && <p>카탈로그 미연결 · {partNames(unlinked)}</p>}
      {!!missing.length && <p>미입력 · {partNames(missing)}</p>}
      {[...groups].map(([label, list]) => list.length > 0 && <div key={label}>
        <strong>{label} {list.length}개</strong>
        <ul>{list.map((check, index) => <li key={`${check.code}-${index}`}>{check.message}</li>)}</ul>
      </div>)}
      <p>CPU·메인보드·RAM·그래픽카드·파워·케이스의 일부 규격을 비교합니다.
        쿨러·저장장치·모니터, 전체 전력 여유와 실제 PC 동작은 검사 범위에서 제외됩니다.</p>
    </div>
  </details>
}

/** 한 화면에 한 번만 원인과 조작을 표시하고, 상세 내역에는 모든 검사 원문을 남긴다. */
export function CompatibilityReport({ guide, renderItemAction, onLinkParts, onRetry, children }: Props) {
  const { summary, conflicts, actions, waiting, checks, error, scope } = guide
  const hasIssues = !!(conflicts.length || actions.length)
  const showCaseFit = guide.caseFitConfirmed && !!actions.length
  const edit = onLinkParts && (scope.unlinked.length || scope.missing.length) && guide.status !== 'loading'
    ? <button className="link-button" type="button" onClick={onLinkParts}>
      {scope.missing.length ? '내 PC에서 부품 정보 보완하기' : '내 PC에서 연결하기'}
    </button> : null

  function itemList(items: GuideItem[], kind: 'conflict' | 'action') {
    if (!items.length) return null
    const label = kind === 'conflict' ? '비호환' : '확인 필요'
    return <ul className={`compat-report__list is-${kind}`} aria-label={label}>
      {items.map((item, index) => <li key={`${item.checks[0].code}-${index}`}>
        <p>{item.message}</p>
        {renderItemAction?.(item, kind)}
      </li>)}
    </ul>
  }

  return <div className="compat-report">
    <div className="compat-report__head">
      <h3>호환성</h3>
      <strong role="status" aria-atomic="true" className={showCaseFit ? 'is-good' : `is-${summary.tone}`}>
        {showCaseFit ? <>비호환 없음<span className="visually-hidden"> · {summary.title}</span></> : summary.title}
      </strong>
    </div>
    {showCaseFit && <p>
      메인보드와 파워의 장착 규격, 파워 길이가 케이스 기준에 맞습니다.
    </p>}
    {itemList(conflicts, 'conflict')}
    {children}
    {(!!conflicts.length || showCaseFit) && !!actions.length &&
      <strong className="compat-report__secondary">확인 필요 {actions.length}건</strong>}
    {itemList(actions, 'action')}
    {waiting && <div className="compat-report__next">
      <p>{waiting.message}</p>
      {renderItemAction?.(waiting, 'waiting')}
    </div>}
    {!hasIssues && !waiting && <p>{error || summary.detail}</p>}
    {guide.status === 'error' && onRetry && <button type="button" className="link-button" onClick={onRetry}>호환성 다시 검사</button>}
    {edit}
    {checks.length > 0 && <CheckDetails guide={guide} />}
  </div>
}
