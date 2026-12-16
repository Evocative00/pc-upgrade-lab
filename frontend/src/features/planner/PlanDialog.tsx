import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import './plan-dialog.css'

type DialogProps = {
  title: string
  className?: string
  onClose: () => void
  children: ReactNode
}

// 열린 동안만 마운트한다. 초점 이동·복원과 배경의 키보드 차단은 브라우저가 담당한다.
export function PlanDialog({ title, className = '', onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])

  return <dialog ref={dialog} aria-labelledby={titleId} className={`plan-dialog ${className}`}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="plan-dialog-inner">
      <header className="plan-dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button type="button" aria-label={`${title} 닫기`} onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M6 18L18 6" /></svg>
        </button>
      </header>
      <div className="plan-dialog-body">{children}</div>
    </div>
  </dialog>
}
