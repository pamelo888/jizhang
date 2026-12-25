import { useState, type FocusEvent, type FormEvent, type ReactNode } from 'react'
import { Icon } from '../../components/Icon'
import { Keypad } from '../../components/Keypad'
import { FormError } from '../../components/Page'
import { pressKey } from '../../domain/keypad'
import { formatRM, parseAmount } from '../../domain/money'
import { Peek } from '../../themes/art'
import { useGoBack } from '../../ui/navigation'
import { MONEY_ERRORS } from '../../ui/text'

const usesPhoneKeyboard = (target: EventTarget) =>
  target instanceof HTMLInputElement && !['checkbox', 'radio', 'date', 'file'].includes(target.type)

/** 所有记账表单共用的外框：上面是金额，中间是各自的栏目，下面是数字键盘。 */
export function AmountForm({ heading, amountText, onAmount, busy, error, onSubmit, children }: {
  heading: ReactNode
  amountText: string
  onAmount: (text: string) => void
  busy: boolean
  error: string | null
  onSubmit: () => Promise<void>
  children: ReactNode
}) {
  const [typing, setTyping] = useState(false)
  const goBack = useGoBack('/')
  const amount = parseAmount(amountText)
  const problem = !amount.ok && !['empty', 'incomplete'].includes(amount.error) ? MONEY_ERRORS[amount.error] : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void onSubmit()
  }

  return (
    <form className="entry" onSubmit={submit}>
      <div className="entry-top">
        <header className="page-header">
          <button type="button" className="icon-button back" onClick={goBack} aria-label="关闭"><Icon name="close" /></button>
          {heading}
        </header>
        <div className="perch">
          <Peek mood="open" />
          <label className="amount-field">
            <span>RM</span>
            {/* inputMode="none"：手机上用下面的键盘，电脑上可以直接打字。 */}
            <input aria-label="金额" inputMode="none" autoComplete="off" autoFocus placeholder="0.00"
              value={amountText} onChange={(event) => onAmount(event.target.value)} />
          </label>
        </div>
        <p className="amount-hint" aria-live="polite">
          {problem ? <span className="bad">{problem}</span>
            : amount.ok && /[+\-−]/.test(amountText.trim()) ? `= ${formatRM(amount.sen)}` : ''}
        </p>
      </div>

      <div className="entry-fields"
        onFocus={(event: FocusEvent) => setTyping(usesPhoneKeyboard(event.target))} onBlur={() => setTyping(false)}>
        {children}
      </div>

      <div className={typing ? 'entry-bottom typing' : 'entry-bottom'}>
        <FormError text={error} />
        <Keypad busy={busy} onKey={(key) => onAmount(pressKey(amountText, key))} />
      </div>
    </form>
  )
}
