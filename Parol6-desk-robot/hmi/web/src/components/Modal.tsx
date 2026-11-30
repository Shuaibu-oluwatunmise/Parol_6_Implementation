import { useEffect, useRef, useState, type ReactNode } from 'react'

interface PromptProps {
  title: string
  label?: string
  initial?: string
  confirmLabel?: string
  onConfirm: (value: string) => void
  onCancel: () => void
  error?: string | null
}

/** Touch-friendly text prompt. The on-screen keyboard opens because the input is focused. */
export function PromptModal({ title, label, initial = '', confirmLabel = 'Save', onConfirm, onCancel, error }: PromptProps) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const t = window.setTimeout(() => {
      ref.current?.focus()
      ref.current?.select()
    }, 50)
    return () => window.clearTimeout(t)
  }, [])
  const ok = value.trim().length > 0
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        className="modal"
        onSubmit={(e) => {
          e.preventDefault()
          if (ok) onConfirm(value.trim())
        }}
      >
        <h2>{title}</h2>
        {label && <p>{label}</p>}
        <input ref={ref} type="text" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!ok}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}

interface ConfirmProps {
  title: string
  body?: ReactNode
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmModal({ title, body, confirmLabel = 'OK', danger, onConfirm, onCancel }: ConfirmProps) {
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal">
        <h2>{title}</h2>
        {body && <p>{body}</p>}
        <div className="actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
