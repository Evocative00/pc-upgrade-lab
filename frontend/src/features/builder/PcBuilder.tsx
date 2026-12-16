import type { ReactNode } from 'react'
import { CatalogPrice } from '../catalog/CatalogPrice.tsx'
import { CatalogPickerDialog } from './CatalogPickerDialog.tsx'
import { formatProjectPrice, specificationRows } from '../catalog/catalogPresentation.ts'
import { formatKrw } from '../catalog/priceInsightPresentation.ts'
import type { CatalogModel, CatalogProduct, CatalogSpecification } from '../catalog/catalogTypes.ts'
import { MotherboardStorageDetail } from '../catalog/MotherboardStorageDetail.tsx'
import { getPartTypeInfo } from '../pc/partCategories.ts'
import { getPartStatus } from '../pc/partDraft.ts'
import type { PartDraft } from '../pc/types.ts'
import {
  applyCatalogSelection, applyCatalogModelSelection, applyManualSelection, assignSlots, diagramTarget, resolvePickTarget,
  shortPartName, priceTotal, ramModuleViews, slotInfo, slotOfDraft, type PickTarget, type SlotId,
} from './buildSlots.ts'
import { CaseView, type SlotView } from './CaseView.tsx'
import { gpuDiagram } from './gpuDiagram.ts'
import { PcViewerButton } from '../pc-viewer/PcViewerButton.tsx'
import { incompatibleByDraft } from './compatibility.ts'
import { buildCompatibilityGuide, compatibilityScope, type CompatibilityGuide, type GuideItem } from './compatibilityGuide.ts'
import { CompatibilityReport } from './CompatibilityReport.tsx'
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
  compatibilityId: string
  onRetry: () => void
  // 왼쪽 칸에 넣을 부품 입력란 (PC 입력 폼의 '부품 구성')
  children: ReactNode
  // 구성 요약에서 진단 조건으로 이동한다.
  nextStep: ReactNode
}

function partLabel(drafts: PartDraft[], type: PartDraft['type'], current?: PartDraft) {
  const rows = drafts.filter(row => row.type === type)
  const number = current ? rows.indexOf(current) + 1 : rows.length + 1
  return getPartTypeInfo(type).label + (rows.length > 1 || number > 1 ? ` ${number}` : '')
}

// 동일 부품을 변경하는 버튼은 첫 사유에만 배치한다. 렌더링 순서와 무관하게 매번 같은 결과를 만든다.
function reportActions(drafts: PartDraft[], guide: CompatibilityGuide, onTarget: Props['onTarget']) {
  const buttons = new Map<GuideItem, ReactNode>()
  const offered = new Set<string>()

  function openPicker(draft: PartDraft, verb: string) {
    return (
      <button type="button" key={draft.key} className="builder__compat-action" aria-haspopup="dialog"
        onClick={() => onTarget({ slot: slotOfDraft(drafts, draft), draftKey: draft.key })}>
        {partLabel(drafts, draft.type, draft)} {verb}
      </button>
    )
  }

  function review(item: GuideItem, draft: PartDraft, quantity: boolean) {
    const key = `${quantity ? 'quantity' : 'input'}:${draft.key}`
    if (offered.has(key)) return
    offered.add(key)
    const selector = quantity ? 'input[type="number"]' : 'input'
    buttons.set(item, (
      <button type="button" className="builder__compat-action" onClick={() =>
        document.querySelector<HTMLInputElement>(`[data-part-key="${CSS.escape(draft.key)}"] ${selector}`)?.focus()}>
        {partLabel(drafts, draft.type, draft)} {quantity ? '수량 확인' : '입력 확인'}
      </button>
    ))
  }

  // 개별 RAM의 검사 인덱스는 수량 오류 행을 제외한 요청 순서로 해석한다.
  for (const item of guide.conflicts) {
    const affected = incompatibleByDraft(drafts, { status: 'INCOMPATIBLE', checks: item.checks })
    const rows = drafts.filter(row => affected.has(row.key))
    const ram = rows.find(row => row.type === 'RAM')
    if (ram && item.checks.some(check => check.affectedFields.includes('ram'))) {
      review(item, ram, true)
      continue
    }
    const choices = rows.filter(row => !offered.has(`pick:${row.key}`))
    if (choices.length) {
      choices.forEach(row => offered.add(`pick:${row.key}`))
      buttons.set(item, <span className="builder__compat-actions">{choices.map(row => openPicker(row, '변경'))}</span>)
    }
  }

  // 수량·중복 입력은 폼에서 바로 고칠 수 있다. BIOS나 케이블 등의 확인 사항에는 교체를 권하지 않는다.
  for (const item of guide.actions) {
    const { code } = item.checks[0]
    const row = drafts.find(draft => getPartStatus(draft) !== 'empty' &&
      (code === `${draft.type}_SELECTION` || code === `${draft.type}_QUANTITY` ||
        (draft.type === 'RAM' && (code === 'RAM_SELECTION_COUNT' || code === `RAM_QUANTITY_${draft.key}`))))
    if (row) review(item, row, code.startsWith('RAM_QUANTITY_'))
  }

  const { waiting } = guide
  if (waiting) {
    for (const type of waiting.types) {
      const rows = drafts.filter(draft => draft.type === type)
      const missing = rows.find(row => !row.catalogProductId && getPartStatus(row) !== 'empty')
        ?? rows.find(row => getPartStatus(row) === 'empty')
      if (!missing || offered.has(`pick:${missing.key}`)) continue
      buttons.set(waiting, openPicker(missing, getPartStatus(missing) === 'empty' ? '선택' : '상품 연결'))
      break
    }
  }
  return buttons
}

// 메인보드 기준 포트·슬롯 정보. 카탈로그에 있는 제원만 보여 주고, 자료가 없는 항목은 미확인으로 둔다.
function BoardPorts({ productId, entry, onRetry }: {
  productId: string
  entry: DetailEntry | undefined
  onRetry: (id: string) => void
}) {
  const board = entry?.status === 'done' && entry.detail.product.type === 'MOTHERBOARD' ? entry.detail : null
  const error = entry?.status === 'error' ? entry.message
    : entry?.status === 'done' && !board ? '연결된 제품의 부품 종류를 확인해 주세요.' : null

  return (
    <section className="board-ports" aria-label="메인보드 포트·슬롯">
      <h3>메인보드 포트·슬롯</h3>
      {(!entry || entry.status === 'loading') && <p className="muted" role="status">메인보드 제원을 불러오는 중…</p>}
      {error !== null && <>
        <p className="error" role="alert">메인보드 제원을 불러오지 못했습니다. {error}</p>
        <button type="button" className="button button--ghost" onClick={() => onRetry(productId)}>메인보드 제원 다시 조회</button>
      </>}
      {board && <>
        <dl className="catalog-specs">
          {specificationRows('MOTHERBOARD', board.specification).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <MotherboardStorageDetail key={board.product.id} productId={board.product.id} />
      </>}
    </section>
  )
}

// 구성 화면의 입력과 배치도, 가격 합계는 PC 입력 폼의 부품 항목을 공유한다.
export function PcBuilder({ stateKey, drafts, updateDrafts, target: savedTarget, onTarget,
  compatibility, compatibilityId, onRetry, children, nextStep }: Props) {
  const slots = assignSlots(drafts)
  const guide = buildCompatibilityGuide(compatibility, compatibilityScope(drafts))
  const actions = reportActions(drafts, guide, onTarget)
  const named = drafts.filter((draft) => getPartStatus(draft) !== 'empty')
  const catalogIds = named.flatMap((draft) => draft.catalogProductId ?? [])
  const { entries: details, retry, refreshAll } = useCatalogDetails(catalogIds)
  const failedLookups = catalogIds.filter((id) => details[id]?.status === 'error').length
  const loading = catalogIds.filter((id) => !details[id] || details[id].status === 'loading').length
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
  const current = drafts.find(draft => draft.type === targetType && draft.key === target?.draftKey)
  const activeTarget = target && (target.draftKey === null || current) ? target : null
  const activeLabel = targetType && partLabel(drafts, targetType, current)

  function choose(product: CatalogProduct, specification: CatalogSpecification) {
    if (!activeTarget) return
    updateDrafts((current) => applyCatalogSelection(current, activeTarget, product, specification))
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
  const missing = total.unpriced - loading
  const partial = total.pricedItems > 0 && total.pricedItems < named.length

  return (
    <section className="builder" aria-label="PC 구성">
      <div className="builder__layout">
        <div className="builder__parts">{children}</div>

        <div className="builder__visual">
          <div className="builder__view-head">
            <h2>부품 배치도</h2>
            <PcViewerButton parts={named} entries={details} />
          </div>
          <div className="builder__view">
            <CaseView slots={views} ramModules={ram.modules} gpu={gpuDiagram(slots.GPU, details)}
              active={activeTarget} onPick={(slot, index) => onTarget(diagramTarget(drafts, slot, index))} />
          </div>
          <div className="builder__diagram-note">
            <p className="muted">슬롯을 눌러 부품을 검색하세요.
              {ram.installedCount > ram.modules.length && ` RAM ${ram.installedCount}개 중 첫 ${ram.modules.length}개만 표시합니다.`}</p>
            <details className="builder-guide">
              <summary>ATX 배치도 안내</summary>
              <p>ATX 기준 예시입니다. 실제 부품의 크기와 위치, 장착 가능한 수량은 다를 수 있습니다.</p>
              {!boardProductId && <p>카탈로그에서 메인보드를 선택하면 슬롯 정보를 볼 수 있습니다.</p>}
              <p>USB 포트·허브·팬 헤더 정보는 카탈로그에서 제공하지 않습니다.</p>
            </details>
          </div>
          {boardProductId && <BoardPorts productId={boardProductId} entry={details[boardProductId]} onRetry={retry} />}
        </div>

        <aside className="builder__summary" aria-label="구성 요약">
          <div className="builder-card builder__overview">
            <h2>구성 요약</h2>
            {named.length > 0 && <div className="builder__totals">
              <div className="builder__total">
                <span>{partial ? '부분 합계' : '구성 합계'}</span>
                <strong className="builder__price">{total.pricedItems > 0 ? formatKrw(total.amountKrw) : '—'}</strong>
              </div>
              <p className="muted" role="status">
                {named.length}개 항목 중 {total.pricedItems}개 반영
                {loading > 0 && ` · 조회 중 ${loading}개`}
                {missing > 0 && ` · 가격 미확인 ${missing}개`}
              </p>
              {total.quantityNeedsCheck > 0 && <p className="builder__pending">
                {total.quantityNeedsCheck}개 항목의 수량이나 RAM 판매 묶음을 확인해 주세요. 이 항목은 합계에서 제외했습니다.
              </p>}
              {total.pricedItems > 0 && <p className="muted">비교용 가격이며 실제 구매 금액과 다를 수 있습니다.</p>}
            </div>}
            {catalogIds.length > 0 && <div className="builder__price-tools">
              <details className="builder-guide">
                <summary>가격 기준</summary>
                <p>가격을 확인한 제품의 단가에 수량을 곱해 더합니다. RAM은 같은 제품의 장착 수량을 모두 더해 판매 묶음이 맞을 때만 계산합니다.</p>
              </details>
              <button type="button" className="builder__refresh" onClick={refreshAll}
                disabled={loading > 0}>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 10a8.5 8.5 0 0 0-15-4l-2 3m0-6v6h6m-5 5a8.5 8.5 0 0 0 15 4l2-3m0 6v-6h-6" />
                </svg>
                가격 새로고침
              </button>
            </div>}
            {nextStep}
          </div>
          <section id={compatibilityId} className="builder-card builder__compat" tabIndex={-1} aria-label="호환성">
            <CompatibilityReport guide={guide} onRetry={onRetry} renderItemAction={item => actions.get(item)} />
          </section>
          {named.length > 0 && <details className="builder-card builder__items">
            <summary>부품별 단가
              {failedLookups > 0 ? <span className="error">조회 실패 {failedLookups}건</span>
                : <span className="muted">제품 연결 {catalogIds.length}건</span>}
            </summary>
            <dl className="builder__list">
              {named.map((draft) => {
                const entry = detailOf(draft)
                const detail = productOf(draft)
                const kitSize = draft.type === 'RAM' ? detail?.specification.moduleCount : null
                const placed = Object.entries(slots).find(([, item]) => item.key === draft.key)
                const label = placed ? slotInfo(placed[0] as SlotId).label : getPartTypeInfo(draft.type).label
                const state = !draft.catalogProductId
                  ? `${draft.catalogModelId ? '모델 확인 · 상품 미연결' : '카탈로그 미연결'} · 가격 미확인`
                  : detail ? formatProjectPrice(detail.product)
                    : entry?.status === 'error' ? `가격·제원 조회 실패: ${entry.message}` : '가격·제원 불러오는 중'
                return (
                  <div key={draft.key} className={`builder__row builder__row--${getPartStatus(draft)}`}
                    title={`${draft.displayName} · ${state}`}>
                    <dt>{label}{draft.quantity > 1 && ` ×${draft.quantity}`}</dt>
                    <dd className="builder__name">{shortPartName(draft.type, draft.displayName)}</dd>
                    <dd className="builder__row-price">
                      {typeof kitSize === 'number' && kitSize > 1 && <small>{kitSize}개 묶음</small>}
                      {detail ? <CatalogPrice product={detail.product} compact />
                        : entry?.status === 'error'
                          ? <button type="button" className="link-button" onClick={() => retry(draft.catalogProductId!)}>다시 조회</button>
                          : <span aria-hidden="true">{draft.catalogProductId ? '…' : '—'}</span>}
                      {!detail && <span className="visually-hidden">{state}</span>}
                    </dd>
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
