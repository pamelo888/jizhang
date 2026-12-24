import type { ReactNode } from 'react'

export function Switch({ label, hint, checked, disabled, onChange }: {
  label: string
  hint?: ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="switch-row">
      <span className="row-text"><span>{label}</span>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled}
        onChange={(event) => onChange(event.target.checked)} />
    </label>
  )
}
