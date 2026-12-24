/** 余额输入框，可以是 0 或负数。手机的数字键盘不一定有负号，所以另外放一个按钮。 */
export function BalanceInput({ id, label, value, disabled, onChange }: {
  id: string
  label: string
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const negative = /^[-−]/.test(value)
  return (
    <div className="balance-input">
      <button type="button" aria-pressed={negative} aria-label={`${label}是负数`} disabled={disabled}
        onClick={() => onChange(negative ? value.slice(1) : `-${value}`)}>−</button>
      <span aria-hidden="true">RM</span>
      <input id={id} aria-label={label} inputMode="decimal" autoComplete="off" placeholder="0.00"
        disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}
