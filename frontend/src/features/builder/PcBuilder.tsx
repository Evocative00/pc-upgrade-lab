import type { ReactNode } from 'react'
import { CatalogPrice } from '../catalog/CatalogPrice.tsx'
import { CatalogPickerDialog } from './CatalogPickerDialog.tsx'
import { formatProjectPrice, specificationRows } from '../catalog/catalogPresentation.ts'
import type { CatalogModel, CatalogProduct } from '../catalog/catalogTypes.ts'
import { MotherboardStorageDetail } from '../catalog/MotherboardStorageDetail.tsx'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import { getPartStatus } from '../pc/partDraft.ts'
import type { PartDraft } from '../pc/types.ts'
import {
  applyCatalogSelection, applyCatalogModelSelection, applyManualSelection, assignSlots, diagramTarget, resolvePickTarget,
  shortPartName, priceTotal, referencePriceTotal, ramModuleViews, slotInfo, type PickTarget, type SlotId,
} from './buildSlots.ts'
import { CaseView, type SlotView } from './CaseView.tsx'
import type { CompatibilityStatus } from './compatibility.ts'
import { useCatalogDetails, type DetailEntry } from './useCatalogDetails.ts'
import type { CompatibilityState } from './useCompatibility.ts'
import './pc-builder.css'

// 배치도와 부품 행 모두 같은 입력 항목의 키를 사용한다.
export type { PickTarget } from './buildSlots.ts'

type Props = {
  stateKey: string
  drafts: PartDraft[]
  updateDrafts: (update: (drafts: PartDraft[]) => PartDraft[]) => void
  target: PickTarget | null
  onTarget: (target: PickTarget | null) => void
  compatibility: CompatibilityState
  // 불가 판정을 받은 부품 행 key → 경고 문구
  warnings: Map<string, string[]>
  // 왼쪽 칸에 넣을 부품 입력란 (PC 입력 폼의 '부품 구성')
  children: ReactNode
  // 구성 요약에서 진단 조건으로 이동한다.
  nextStep: ReactNode
}

// 호환성 3단계. 검사 결과가 없을 때는 어느 단계도 켜지 않는다(양호로 보이지 않게).
const STEPS: { status: CompatibilityStatus; icon: string; label: string }[] = [
  { status: 'COMPATIBLE', icon: '✓', label: '호환' },
  { status: 'NEEDS_CHECK', icon: '!', label: '확인 필요' },
  { status: 'INCOMPATIBLE', icon: '✕', label: '불가' },
]
const ORDER: Record<CompatibilityStatus, number> = { INCOMPATIBLE: 0, NEEDS_CHECK: 1, COMPATIBLE: 2 }

function CompatibilityPanel({ state }: { state: CompatibilityState }) {
  const current = state.status === 'done' ? state.result.status : null
  const checks = state.status === 'done' ? state.result.checks : []
  const stateLabel = state.status === 'done' ? STEPS.find((step) => step.status === current)!.label
    : { idle: '미검사', loading: '검사 중', error: '검사 실패' }[state.status]
  return (
    <section className="builder-card compat" aria-label="호환성 체크">
      <div className="builder-card__head">
        <h3>호환성 체크</h3>
        <span className="builder-card__tag" data-status={current} role="status">{stateLabel}</span>
      </div>
      {/* 검사 결과가 없으면 수를 비워 둔다(0건 = 양호로 보이지 않게). */}
      <ol className="compat__steps">
        {STEPS.map((step) => (
          <li key={step.status} className={`compat__step compat__step--${step.status.toLowerCase()}`}
            aria-current={current === step.status ? 'step' : undefined}>
            <strong>{state.status === 'done' ? checks.filter((check) => check.status === step.status).length : '—'}</strong>
            {step.label}
          </li>
        ))}
      </ol>
      {state.status === 'error' && <p className="error" role="alert">{state.message}</p>}
      {state.status === 'done' && (
        <ul className="compat__checks">
          {[...state.result.checks].sort((a, b) => ORDER[a.status] - ORDER[b.status]).map((check, index) => (
            <li key={`${check.code}-${index}`} className={`compat__check compat__check--${check.status.toLowerCase()}`}>
              <span aria-hidden="true">{STEPS.find((step) => step.status === check.status)!.icon}</span>
              <span>{check.message}</span>
            </li>
          ))}
        </ul>
      )}
      {state.status === 'idle' && <p className="muted">검색에서 제품을 연결하면 호환성을 검사합니다.</p>}
      <details className="builder-guide">
        <summary>검사 범위</summary>
        <p>CPU·메인보드·RAM 규격과 그래픽카드·파워·케이스의 장착 및 전원 조건을 확인합니다.</p>
        <p>저장장치·쿨러, 그래픽 슬롯·전원 연결과 전체 PC 동작은 별도 확인이 필요합니다.</p>
      </details>
    </section>
  )
}

// 메인보드 기준 포트·슬롯 정보. 카탈로그에 있는 제원만 보여 주고, 자료가 없는 항목은 미확인으로 둔다.
function BoardPorts({ productId, entry, onRetry }: {
  productId: string | null
  entry: DetailEntry | undefined
  onRetry: (id: string) => void
}) {
  const board = entry?.status === 'done' && entry.detail.product.type === 'MOTHERBOARD' ? entry.detail : null
  const error = entry?.status === 'error' ? entry.message
    : entry?.status === 'done' && !board ? '연결된 제품의 부품 종류를 확인해 주세요.' : null

  return (
    <section className="board-ports" aria-label="메인보드 포트·슬롯">
      <h3>메인보드 포트·슬롯</h3>
      {!productId && <p className="muted">카탈로그에서 메인보드를 고르면 슬롯 정보를 볼 수 있습니다.</p>}
      {productId && (!entry || entry.status === 'loading') && <p className="muted" role="status">메인보드 제원을 불러오는 중…</p>}
      {productId && error !== null && <>
        <p className="error" role="alert">메인보드 제원을 불러오지 못했습니다. {error}</p>
        <button type="button" className="button button--ghost" onClick={() => onRetry(productId)}>메인보드 제원 다시 조회</button>
      </>}
      {board && <>
        <dl className="catalog-specs">
          {specificationRows('MOTHERBOARD', board.specification).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
          <div><dt>USB 포트·허브·팬 헤더</dt><dd>미확인 (카탈로그 자료 없음)</dd></div>
        </dl>
        <MotherboardStorageDetail key={board.product.id} productId={board.product.id} />
      </>}
    </section>
  )
}

// 2D 구성 화면: 부품 구성 입력 | 케이스 그림 | 요약·상태·현재 상품가. 내용은 PC 입력 폼의 부품 항목과 같은 데이터다.
export function PcBuilder({ stateKey, drafts, updateDrafts, target: savedTarget, onTarget, compatibility, warnings, children, nextStep }: Props) {
  const slots = assignSlots(drafts)
  const named = drafts.filter((draft) => getPartStatus(draft) !== 'empty')
  const catalogIds = named.flatMap((draft) => draft.catalogProductId ?? [])
  const { entries: details, retry, refreshAll } = useCatalogDetails(catalogIds)
  const failedLookups = catalogIds.filter((id) => details[id]?.status === 'error').length
  const boardProductId = slots.MOTHERBOARD?.catalogProductId ?? null
  const detailOf = (draft: PartDraft) => draft.catalogProductId ? details[draft.catalogProductId] : undefined
  const productOf = (draft: PartDraft) => {
    const entry = detailOf(draft)
    return entry?.status === 'done' && entry.detail.product.type === draft.type ? entry.detail : null
  }

  const views: Partial<Record<SlotId, SlotView>> = {}
  for (const [id, draft] of Object.entries(slots) as [SlotId, PartDraft][]) {
    views[id] = { name: shortPartName(draft.type, draft.displayName), fadeKey: `${draft.key}:${draft.catalogProductId ?? draft.displayName}` }
  }
  const ram = ramModuleViews(named, (draft) => productOf(draft)?.specification ?? null)
  // 검색 대상 행을 지우거나 재스캔한 뒤에는 이전 검색 결과를 다른 행에 적용하지 않는다.
  const target = savedTarget && resolvePickTarget(drafts, savedTarget)
  const targetType = target && slotInfo(target.slot).type
  const rows = drafts.filter(draft => draft.type === targetType)
  const current = rows.find(draft => draft.key === target?.draftKey)
  const activeTarget = target && (target.draftKey === null || current) ? target : null
  const rowNumber = current ? rows.indexOf(current) + 1 : rows.length + 1
  const numbered = rows.length > 1 || rowNumber > 1
  const activeLabel = targetType && `${getPartTypeInfo(targetType).label}${numbered ? ` ${rowNumber}` : ''}`

  function choose(product: CatalogProduct) {
    if (!activeTarget) return
    updateDrafts((current) => applyCatalogSelection(current, activeTarget, product))
    onTarget(null)
  }

  function chooseModel(model: CatalogModel) {
    if (!activeTarget) return
    updateDrafts((current) => applyCatalogModelSelection(current, activeTarget, model))
    onTarget(null)
  }

  function chooseManual(name: string) {
    if (!activeTarget) return
    updateDrafts(drafts => applyManualSelection(drafts, activeTarget, name))
    onTarget(null)
  }

  const total = priceTotal(named.map((draft) => ({ draft, detail: productOf(draft) })))
  const referenceTotal = referencePriceTotal(named.map((draft) => ({ draft, detail: productOf(draft) })))

  return (
    <section className="builder" aria-label="PC 구성">
      <div className="builder__layout">
        <div className="builder__parts">{children}</div>

        <div className="builder__visual">
          <div className="builder__view-head">
            <h2>부품 배치도</h2><span>ATX 예시</span>
          </div>
          <div className="builder__view">
            <CaseView slots={views} ramModules={ram.modules}
              active={activeTarget} onPick={(slot, index) => onTarget(diagramTarget(drafts, slot, index))} />
          </div>
          <p className="muted">슬롯을 눌러 부품을 검색하세요. 실제 부품의 크기와 위치, 장착 가능 수는 다를 수 있습니다.
            {ram.installedCount > 0 && ` RAM 장착 ${ram.installedCount}개 중 첫 ${ram.modules.length}개를 표시합니다.`}</p>
          <BoardPorts productId={boardProductId} entry={boardProductId ? details[boardProductId] : undefined} onRetry={retry} />
        </div>

        <aside className="builder__summary" aria-label="구성 요약">
          <div className="builder-card builder__overview">
            <div className="builder-card__head">
              <h2>구성 요약</h2>
              <span className="builder-card__tag">{named.length}개 항목</span>
            </div>
            <div className="builder__totals">
              <div className="builder__total">
                <span>현재 상품가 합계</span>
                <strong className="builder__price">{total.pricedItems > 0 ? total.currentKrw.toLocaleString('ko-KR') : '—'} 원</strong>
              </div>
              <div className="builder__total">
                <span>참고가격 합계</span>
                <strong className="builder__price builder__price--sub">{referenceTotal.pricedItems > 0 ? referenceTotal.referenceKrw.toLocaleString('ko-KR') : '—'} 원</strong>
              </div>
              {named.length > 0 && <p className="muted">
                현재가 {total.pricedItems}개 · 참고가 {referenceTotal.pricedItems}개 반영
              </p>}
              {total.quantityNeedsCheck > 0 && <p className="builder__pending">
                수량이나 RAM 판매 묶음을 확인할 {total.quantityNeedsCheck}건은 현재가 합계에서 제외했습니다.
              </p>}
            </div>
            <div className="builder__price-tools">
              <details className="builder-guide">
                <summary>가격 기준</summary>
                <p>현재 상품가는 유효한 판매가만 합산합니다. RAM은 장착 모듈 수와 상품의 판매 묶음이 맞아야 합니다.</p>
                <p>참고가격은 판매가를 우선하며 과거가·출시가·추정가를 포함합니다. 실제 구매 비용과 다를 수 있습니다.</p>
                {named.length > 0 && <>
                  <p>가격 미확인·미연결 등으로 제외한 항목은 현재가 {total.unpriced}개, 참고가 {referenceTotal.unpriced}개입니다.</p>
                  {referenceTotal.quantityNeedsCheck > 0 && <p>수량·RAM 묶음을 확인할 {referenceTotal.quantityNeedsCheck}건은 참고 합계에서 제외했습니다.</p>}
                </>}
              </details>
              <button type="button" className="builder__refresh" onClick={refreshAll}
                disabled={catalogIds.length === 0 || catalogIds.some((id) => !details[id] || details[id].status === 'loading')}>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 10a8.5 8.5 0 0 0-15-4l-2 3m0-6v6h6m-5 5a8.5 8.5 0 0 0 15 4l2-3m0 6v-6h-6" />
                </svg>
                가격 새로고침
              </button>
            </div>
            {nextStep}
          </div>
          <CompatibilityPanel state={compatibility} />
          {named.length > 0 && <details className="builder-card builder__items">
            <summary>부품별 가격
              {failedLookups > 0 ? <span className="error">조회 실패 {failedLookups}건</span>
                : <span className="muted">제품 연결 {catalogIds.length}건</span>}
            </summary>
            <dl className="builder__list">
              {named.map((draft) => {
                const entry = detailOf(draft)
                const detail = productOf(draft)
                const placed = Object.entries(slots).find(([, item]) => item.key === draft.key)
                const label = placed ? slotInfo(placed[0] as SlotId).label : getPartTypeInfo(draft.type).label
                const state = !draft.catalogProductId
                  ? `${draft.catalogModelId ? '모델 확인 · 상품 미연결' : '카탈로그 미연결'} · 현재 상품가 없음`
                  : detail ? formatProjectPrice(detail.product)
                    : entry?.status === 'error' ? `가격·제원 조회 실패: ${entry.message}` : '가격·제원 불러오는 중'
                return (
                  <div key={draft.key} className={`builder__row builder__row--${getPartStatus(draft)}${warnings.has(draft.key) ? ' builder__row--invalid' : ''}`}
                    title={`${draft.displayName} · ${state}`}>
                    <dt>{label}{draft.quantity > 1 && ` ×${draft.quantity}`}</dt>
                    <dd className="builder__name">{shortPartName(draft.type, draft.displayName)}</dd>
                    <dd className="builder__row-price">
                      {detail ? <CatalogPrice product={detail.product} compact />
                        : entry?.status === 'error'
                          ? <button type="button" className="link-button" onClick={() => retry(draft.catalogProductId!)}>다시 조회</button>
                          : <span aria-hidden="true">{draft.catalogProductId ? '…' : '—'}</span>}
                      {!detail && <span className="visually-hidden">{state}</span>}
                    </dd>
                    {warnings.get(draft.key)?.map((message) => (
                      <dd key={message} className="builder__row-warning error">⚠ {message}</dd>
                    ))}
                  </div>
                )
              })}
            </dl>
          </details>}
        </aside>
      </div>

      {activeTarget && activeLabel && targetType && (
        <CatalogPickerDialog key={`${activeTarget.slot}-${activeTarget.draftKey}`} label={activeLabel}
          stateKey={`${stateKey}catalog:${activeTarget.draftKey ?? activeTarget.slot}:`}
          type={targetType} current={current} initialQuery={current?.displayName ?? ''}
          onClose={() => onTarget(null)} onSelect={choose} onSelectModel={chooseModel} onManual={chooseManual} />
      )}
    </section>
  )
}
