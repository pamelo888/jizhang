import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AmountInput } from '../../components/AmountInput'
import { Icon } from '../../components/Icon'
import { Keypad } from '../../components/Keypad'
import { FormError } from '../../components/Page'
import { CURRENCIES, type Currency } from '../../domain/currency'
import { pressKey, pushAmount } from '../../domain/keypad'
import { formatMoney, parseAmount } from '../../domain/money'
import { Peek } from '../../themes/art'
import { useGoBack } from '../../ui/navigation'
import { moneyError } from '../../ui/text'
import { t } from '../../i18n/t'

const usesPhoneKeyboard = (target: EventTarget) =>
  target instanceof HTMLInputElement && !['checkbox', 'radio', 'date', 'file'].includes(target.type)

/** 所有记账表单共用的外框：上面是金额，中间是各自的栏目，下面是数字键盘。 */
export function AmountForm({ heading, currency, amountText, onAmount, busy, error, onSubmit, children }: {
  heading: ReactNode
  currency: Currency
  amountText: string
  onAmount: (text: string) => void
  busy: boolean
  error: string | null
  onSubmit: () => Promise<void>
  children: ReactNode
}) {
  const [typing, setTyping] = useState(false)
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** 晚一点才放回数字键盘：打完字直接点选项时，键盘马上弹回来会盖住选项，那一下就白点了。 */
  const showKeypad = (show: boolean) => {
    clearTimeout(closing.current)
    if (show) closing.current = setTimeout(() => setTyping(false), 250)
    else setTyping(true)
  }
  const goBack = useGoBack('/')
  const amount = parseAmount(amountText)
  const problem = !amount.ok && !['empty', 'incomplete'].includes(amount.error) ? moneyError(amount.error) : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void onSubmit()
  }

  return (
    <form className="entry" onSubmit={submit}>
      <div className="entry-top">
        <header className="page-header">
          <button type="button" className="icon-button back" onClick={goBack} aria-label={t('关闭')}><Icon name="close" /></button>
          {heading}
        </header>
        <div className="perch">
          <Peek mood="open" />
          <label className="amount-field">
            <span>{CURRENCIES[currency].symbol}</span>
            {/* inputMode="none"：手机上用下面的键盘，电脑上可以直接打字。 */}
            <AmountInput aria-label={t('金额')} inputMode="none" autoFocus push={pushAmount}
              value={amountText} onText={onAmount} />
          </label>
        </div>
        <p className="amount-hint" aria-live="polite">
          {problem ? <span className="bad">{problem}</span>
            : amount.ok && /[+\-−]/.test(amountText.trim()) ? `= ${formatMoney(amount.sen, currency)}` : ''}
        </p>
      </div>

      <div className="entry-fields"
        onFocus={(event) => showKeypad(!usesPhoneKeyboard(event.target))} onBlur={() => showKeypad(true)}>
        {children}
      </div>

      <div className={typing ? 'entry-bottom typing' : 'entry-bottom'}>
        <FormError text={error} />
        <Keypad busy={busy} onKey={(key) => onAmount(pressKey(amountText, key))} />
      </div>
    </form>
  )
}
