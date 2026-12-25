import { CURRENCIES, type Currency } from '../domain/currency'
import { useLedger } from '../ui/LedgerContext'
import { monthLabel, shortMonthLabel } from '../ui/text'
import { t } from '../i18n/t'

export interface TrendMonth { month: string; expenseSen: number; incomeSen: number }

/** 刻度取整：1、2、5 乘以 10 的倍数，至少 10 元。 */
function niceMax(sen: number): number {
  const base = 10 ** Math.floor(Math.log10(Math.max(sen, 1000)))
  return [1, 2, 5, 10].map((n) => n * base).find((n) => n >= sen)!
}

/** 每月收入和支出的柱状图。点一个月就看那个月；净退款的月份没有支出柱。 */
export function TrendChart({ months, currency, selected, onSelect }: {
  months: TrendMonth[]
  currency: Currency
  selected: string
  onSelect: (month: string) => void
}) {
  const { money, settings } = useLedger()
  const rm = (sen: number) => money(sen, currency)
  const max = niceMax(Math.max(...months.flatMap((m) => [m.expenseSen, m.incomeSen])))
  const height = (sen: number) => `${(Math.max(0, sen) / max) * 100}%`
  const tick = (sen: number) => (settings.hideAmounts ? '••••' : (sen / 100).toLocaleString('en-US'))
  const figures = (m: TrendMonth) => [
    `${t('收入')} ${rm(m.incomeSen)}`, `${m.expenseSen < 0 ? t('净退款') : t('支出@total')} ${rm(Math.abs(m.expenseSen))}`,
  ].join(t('，'))

  return (
    <div className="panel trend">
      <p className="legend"><span><i className="bar-income" />{t('收入')}</span><span><i className="bar-expense" />{t('支出@total')}</span><small>{CURRENCIES[currency].symbol}</small></p>
      <div className="trend-plot">
        <div className="trend-axis" aria-hidden="true"><span>{tick(max)}</span><span>{tick(max / 2)}</span><span>0</span></div>
        <div className="trend-months">
          {months.map((m) => (
            <button key={m.month} type="button" aria-pressed={m.month === selected} onClick={() => onSelect(m.month)}
              title={figures(m)}
              aria-label={`${monthLabel(m.month)}${t('，')}${figures(m)}`}>
              <span className="trend-bars">
                <i className="bar-income" style={{ height: height(m.incomeSen) }} />
                <i className="bar-expense" style={{ height: height(m.expenseSen) }} />
              </span>
              <span>{shortMonthLabel(m.month)}</span>
            </button>
          ))}
        </div>
      </div>
      <details>
        <summary>{t('看数字')}</summary>
        <table>
          <thead><tr><th>{t('月份')}</th><th>{t('收入')}</th><th>{t('支出@total')}</th></tr></thead>
          <tbody>
            {[...months].reverse().map((m) => (
              <tr key={m.month}><th>{monthLabel(m.month)}</th><td>{rm(m.incomeSen)}</td><td>{m.expenseSen < 0 && `${t('净退款')} `}{rm(Math.abs(m.expenseSen))}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
