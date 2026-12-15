import { useId } from 'react'
import { isBoolean } from '../../../lib/pageState.ts'
import { usePageState } from '../../../lib/usePageState.ts'
import { CatalogPickerDialog } from '../../builder/CatalogPickerDialog.tsx'
import { manualDraftSelection } from '../../builder/buildSlots.ts'
import { getPartTypeInfo } from '../partCategories.ts'
import {
  formatOtherSpecs,
  getCapacityBytes,
  getPartStatus,
  isKnownCapacityValid,
  isUnnamedPart,
  linkCatalog,
  linkCatalogModel,
  renameDraft,
  setCapacityInput,
  unlinkCatalog,
} from '../partDraft.ts'
import type { PartDraft } from '../types.ts'
import { PartStatusBadge } from './PartStatusBadge.tsx'
import { clearStaleVram } from '../gpuVram.ts'
import { VramField } from './VramField.tsx'
import { VramHelpButton } from './VramHelp.tsx'

// 부품 이름에 붙는 작은 선 아이콘. 이름과 조작은 실제 텍스트로 제공한다.
const partIcons: Record<PartDraft['type'], string> = {
  CPU: 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  COOLER: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20 M12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M12 10Q7 3 6 9t4 3m4 0q7-5 1-6t-3 4m0 4q5 7 6 1t-4-3m-4 0q-7 5-1 6t3-4',
  MOTHERBOARD: 'M3 3h18v18H3z M6 6h7v7H6z M17 6v7M6 17h11',
  RAM: 'M2 6h20v11h-8v-2h-4v2H2z M6 9v3m4-3v3m4-3v3m4-3v3M4 17v2m3-2v2m10-2v2m3-2v2',
  GPU: 'M2 4v16M2 6h20v11H2m5 0v2h9v-2 M11 11.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m8 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  STORAGE: 'M2 13l4-8h12l4 8v6H2z M2 13h20M6 16h1m3 0h1',
  PSU: 'M14 2 4 14h7l-1 8 10-12h-7z',
  CASE: 'M5 2h14v20H5z M8 6h8M8 9h8m-3 7a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  MONITOR: 'M2 4h20v13H2z M12 17v4m-5 0h10',
}

type Props = {
  stateKey: string
  draft: PartDraft
  // 같은 종류의 몇 번째 항목인지와 전체 개수 (여러 항목일 때 라벨에 쓴다)
  index: number
  count: number
  onChange: (draft: PartDraft) => void
  onRemove?: () => void
  // 있으면 행 안의 검색 창 대신 구성 화면의 검색 창을 연다.
  onSearch?: () => void
  // 실제 충돌이 있는 행에서만 공통 보고서로 이동한다.
  conflictReportId?: string
}

export function PartRow({ stateKey, draft, index, count, onChange, onRemove, onSearch, conflictReportId }: Props) {
  const nameId = useId()
  const quantityId = useId()
  const capacityId = useId()
  const [pickerOpen, setPickerOpen] = usePageState(`${stateKey}row:${draft.key}:open`, false, isBoolean)
  const info = getPartTypeInfo(draft.type)
  const status = getPartStatus(draft)
  const unnamed = isUnnamedPart(draft)
  const label = count > 1 ? `${info.label} ${index + 1}` : info.label
  const capacityBytes = getCapacityBytes(draft)
  const invalidCapacity = !isKnownCapacityValid(draft.specs.capacityBytes)
  const otherSpecs = formatOtherSpecs(draft)

  return (
    <div className={`part-row part-row--${status}`} data-part-key={draft.key}>
      <div className="part-row__head">
        <svg className="part-row__icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d={partIcons[draft.type]} />
        </svg>
        <label htmlFor={nameId} className="part-row__label">
          {label}
        </label>
        {conflictReportId && (
          <button id={`${nameId}-conflict`} type="button" className="part-row__action part-row__conflict"
            aria-controls={conflictReportId} aria-label={`${label} 비호환 사유 보기`} title="비호환 사유 보기"
            onClick={() => document.getElementById(conflictReportId)?.focus()}>
            비호환
          </button>
        )}
        {unnamed ? <span className="badge badge--manual">입력 중</span> : <PartStatusBadge status={status} />}
        {(draft.matchStatus === 'MATCHED' || draft.catalogModelId) && (
          <button
            type="button"
            className="part-row__action"
            onClick={() => onChange(unlinkCatalog(draft))}
          >
            연결 해제
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            className="part-row__action part-row__action--remove"
            onClick={onRemove}
          >
            제거
          </button>
        )}
      </div>
      <div className="part-row__fields">
        <input
          id={nameId}
          value={draft.displayName}
          maxLength={255}
          aria-describedby={unnamed ? `${nameId}-hint` : conflictReportId ? `${nameId}-conflict` : undefined}
          placeholder="모델명 직접 입력"
          onChange={(event) => onChange(clearStaleVram(draft, renameDraft(draft, event.target.value)))}
        />
        <button
          type="button"
          className="button button--ghost part-row__search"
          data-pick-key={draft.key}
          aria-label={`${label} 검색`}
          aria-haspopup="dialog"
          onClick={() => onSearch ? onSearch() : setPickerOpen((open) => !open)}
          aria-expanded={onSearch ? undefined : pickerOpen}
        >
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          검색
        </button>
      </div>

      {(info.multiple || info.capacityUnit !== null) && <span className="part-row__units">
        {info.multiple && (
          <span className="part-row__unit">
            <label htmlFor={quantityId} className="muted">
              수량
            </label>
            <input
              id={quantityId}
              type="number"
              min={1}
              max={64}
              step={1}
              inputMode="numeric"
              value={Number.isNaN(draft.quantity) ? '' : draft.quantity}
              onChange={(event) =>
                onChange({
                  ...draft,
                  quantity: event.target.value === '' ? NaN : Number(event.target.value),
                  edited: true,
                })
              }
            />
          </span>
        )}
        {info.capacityUnit !== null && (
          <span className="part-row__unit part-row__unit--capacity">
            <label htmlFor={capacityId} className="muted">
              개당
            </label>
            <input
              id={capacityId}
              type="number"
              min={0}
              step="any"
              value={
                draft.capacityText ?? (capacityBytes === null || !Number.isFinite(capacityBytes)
                  ? ''
                  : capacityBytes / info.capacityUnit.bytes)
              }
              placeholder="—"
              title="모르면 비워 두세요 (미확인)"
              aria-invalid={invalidCapacity || undefined}
              aria-describedby={invalidCapacity ? `${capacityId}-error` : undefined}
              onChange={(event) => onChange(setCapacityInput(
                draft,
                event.target.value,
                event.target.validity.badInput,
              ))}
            />
            <span className="muted">{info.capacityUnit.label}</span>
          </span>
        )}
      </span>}
      {draft.type === 'GPU' && draft.displayName.trim() && <VramField draft={draft} onChange={onChange} />}
      {unnamed && <p id={`${nameId}-hint`} className="part-row__hint builder__pending">
        모델명을 입력해야 수량과 용량이 저장과 진단에 반영됩니다.
      </p>}

      {draft.type === 'GPU' && !draft.displayName.trim() && (
        <div className="part-row__hint vram-row-hint">
          그래픽카드를 고르기 전에 <strong>내 VRAM</strong>을 먼저 확인해 두세요. <VramHelpButton variant="link" />
        </div>
      )}

      {invalidCapacity && (
        <p id={`${capacityId}-error`} className="part-row__hint error">
          0보다 큰 유효한 용량을 입력해 주세요. 모르면 비워 주세요.
        </p>
      )}

      {(draft.rawName !== null || otherSpecs.length > 0) && (
        <p className="part-row__hint muted">
          {draft.rawName !== null && <>검출 원문: {draft.rawName}</>}
          {draft.source === 'AUTO' && draft.edited && ' (사용자가 보완함)'}
          {draft.rawName !== null && otherSpecs.length > 0 && ' · '}
          {otherSpecs.join(', ')}
        </p>
      )}

      {pickerOpen && (
        <CatalogPickerDialog
          label={label}
          stateKey={`${stateKey}catalog:${draft.key}:`}
          type={draft.type}
          initialQuery={draft.displayName}
          current={draft}
          onManual={(name) => {
            const next = manualDraftSelection(draft, name)
            if (!next) return
            onChange(next)
            setPickerOpen(false)
          }}
          onClose={() => setPickerOpen(false)}
          onSelect={(product) => {
            onChange(clearStaleVram(draft, linkCatalog(draft, product)))
            setPickerOpen(false)
          }}
          onSelectModel={(model) => {
            onChange(clearStaleVram(draft, linkCatalogModel(draft, model)))
            setPickerOpen(false)
          }}
        />
      )}
    </div>
  )
}
