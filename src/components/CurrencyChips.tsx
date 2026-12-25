import { CURRENCIES, CURRENCY_CODES, type Currency } from '../domain/currency'

/** 四选一的货币。 */
export function CurrencyChips({ legend, value, disabled, onChange }: {
  legend: string
  value: Currency
  disabled?: boolean
  onChange: (currency: Currency) => void
}) {
  return (
    <fieldset disabled={disabled}>
      <legend>{legend}</legend>
      <div className="chips">
        {CURRENCY_CODES.map((code) => (
          <button key={code} type="button" aria-pressed={code === value} onClick={() => onChange(code)}>{CURRENCIES[code].label}</button>
        ))}
      </div>
    </fieldset>
  )
}
