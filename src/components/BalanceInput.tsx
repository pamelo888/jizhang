import type { ReactNode } from 'react'
import { pushNumber } from '../domain/keypad'
import { t } from '../i18n/t'
import { AmountInput } from './AmountInput'

/** 余额输入框，可以是 0 或负数。手机的数字键盘不一定有负号，所以另外放一个按钮。 */
export function BalanceInput({ id, label, unit, value, disabled, onChange }: {
  id: string
  label: string
  /** 货币符号，或选货币的菜单。 */
  unit: ReactNode
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const negative = /^[-−]/.test(value)
  return (
    <div className="balance-input">
      <button type="button" aria-pressed={negative} aria-label={t('{label}是负数', { label })} disabled={disabled}
        onClick={() => onChange(negative ? value.slice(1) : `-${value}`)}>−</button>
      {unit}
      <AmountInput id={id} aria-label={label} disabled={disabled} value={value} onText={onChange}
        push={(typed) => (/^[-−]/.test(typed) ? `-${pushNumber(typed.slice(1))}` : pushNumber(typed))} />
    </div>
  )
}
