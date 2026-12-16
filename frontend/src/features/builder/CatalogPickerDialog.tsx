import { useEffect, useId, useRef } from 'react'
import { CatalogPicker } from '../catalog/CatalogPicker.tsx'
import type { CatalogModel, CatalogProduct, CatalogSpecification } from '../catalog/catalogTypes.ts'
import type { PartType } from '../pc-scan/types.ts'
import type { PartDraft } from '../pc/types.ts'
import { installedQuantityLabel } from '../pc/partDraft.ts'
import { VramHelpButton } from '../pc/components/VramHelp.tsx'

type Props = {
  stateKey: string
  label: string
  type: PartType
  initialQuery: string
  current?: PartDraft
  onManual?: (name: string) => void
  onClose: () => void
  onSelect: (product: CatalogProduct, specification: CatalogSpecification) => void
  onSelectModel: (model: CatalogModel) => void
}

// 네이티브 모달은 배경 조작과 Tab 이탈을 막고, 닫을 때 열었던 자리로 돌아간다.
export function CatalogPickerDialog({ label, current, ...picker }: Props) {
  const { type, onClose } = picker
  const draftKey = current?.key
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const opener = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    dialog.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true })

    return () => {
      dialog.close()
      document.body.style.overflow = previousOverflow
      if (opener !== document.body && (opener instanceof HTMLElement || opener instanceof SVGElement) && opener.isConnected) {
        opener.focus({ preventScroll: true })
      } else {
        // 새로고침으로 복원한 창에는 원래 열었던 버튼의 참조가 없다.
        const row = draftKey && document.querySelector<HTMLButtonElement>(`[data-pick-key="${CSS.escape(draftKey)}"]`)
        const fallback = row || document.querySelector<HTMLInputElement>('.pc-form input')
        fallback?.focus({ preventScroll: true })
      }
    }
  }, [draftKey])

  return (
    <dialog ref={dialogRef} className="builder__picker" aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) onClose()
      }}>
      <header className="catalog-panel__header">
        <h2 id={titleId}>{label} 고르기</h2>
        <div className="catalog-current">
          <span>현재 구성</span>
          <strong title={current?.displayName}>{current?.displayName.trim() || '미입력'}</strong>
          {current && current.displayName.trim() && (current.type === 'RAM' || current.quantity > 1) &&
            <span>{installedQuantityLabel(current)}</span>}
          {current?.catalogProductId && <span>제품 연결됨</span>}
        </div>
        <button type="button" className="button button--ghost" onClick={onClose}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          닫기
        </button>
      </header>
      {type === 'GPU' && <div className="catalog-vram">
        같은 모델도 VRAM 용량이 다를 수 있습니다. 내 그래픽카드와 용량이 같은 제품을 고르세요. <VramHelpButton variant="link" />
      </div>}
      <CatalogPicker {...picker} current={current} />
    </dialog>
  )
}
