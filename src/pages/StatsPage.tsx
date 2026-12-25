import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CategoryBars } from '../components/CategoryBars'
import { Icon } from '../components/Icon'
import { Page } from '../components/Page'
import { TrendChart } from '../components/TrendChart'
import { CURRENCIES, type Currency } from '../domain/currency'
import { monthOf, todayInMalaysia } from '../domain/date'
import { expenseTotals, spendingCurrencies, summarize } from '../domain/ledger'
import { addMonths, categoryTotals, monthRange, tripRecords } from '../domain/stats'
import { Peek } from '../themes/art'
import { useLedger } from '../ui/LedgerContext'
import { monthLabel } from '../ui/text'
import { t } from '../i18n/t'

const TREND_MONTHS = 6
const SHOWN_TRIPS = 3

/** 月份放在网址里，看完明细返回时不会变。 */
export function StatsPage() {
  const { transactions, transactionById, tripById, mainCurrency, money, moneyList } = useLedger()
  const [params, setParams] = useSearchParams()
  const thisMonth = monthOf(todayInMalaysia())
  const asked = params.get('month') ?? ''
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked < thisMonth ? asked : thisMonth
  // 每次只看一种货币；只用一种时不显示选择。
  const choices = useMemo(() => {
    const used = spendingCurrencies(transactions, mainCurrency)
    return used.includes(mainCurrency) ? used : [mainCurrency, ...used]
  }, [transactions, mainCurrency])
  const currency = choices.find((c) => c === params.get('currency')) ?? mainCurrency
  const rm = (sen: number) => money(sen, currency)
  const go = (nextMonth: string, nextCurrency: Currency) => setParams({
    ...(nextMonth !== thisMonth && { month: nextMonth }), ...(nextCurrency !== mainCurrency && { currency: nextCurrency }),
  }, { replace: true })
  const show = (next: string) => go(next, currency)

  const byMonth = useMemo(() => {
    const groups = new Map<string, typeof transactions>()
    for (const t of transactions) {
      const key = monthOf(t.date)
      const group = groups.get(key)
      if (group) group.push(t)
      else groups.set(key, [t])
    }
    return groups
  }, [transactions])
  const trips = useMemo(() => [...tripRecords(transactions, transactionById)]
    .map(([id, records]) => ({
      id, totals: expenseTotals(records, mainCurrency), last: records.reduce((max, t) => (t.date > max ? t.date : max), ''),
    }))
    .sort((a, b) => (a.last < b.last ? 1 : -1)), [transactions, transactionById, mainCurrency])

  const records = byMonth.get(month) ?? []
  const { expenseSen, incomeSen } = summarize(records, currency)
  const balanceSen = incomeSen - expenseSen
  const expenses = categoryTotals(records, 'expense', transactionById, currency)
  const incomes = categoryTotals(records, 'income', transactionById, currency)
  // 图停在最近 6 个月；看更早的月份时才往前移。
  const last = month > addMonths(thisMonth, -TREND_MONTHS) ? thisMonth : month
  const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
    const m = addMonths(last, i - TREND_MONTHS + 1)
    return { month: m, ...summarize(byMonth.get(m) ?? [], currency) }
  })
  const range = monthRange(month)
  const linkTo = (category: string) => `/records?${new URLSearchParams({ category, ...range, ...(choices.length > 1 && { currency }) })}`

  return (
    <Page title={t('统计')}>
      <div className="month-switch">
        <button type="button" className="icon-button" aria-label={t('上个月')} onClick={() => show(addMonths(month, -1))}><Icon name="back" /></button>
        <h2 aria-live="polite">{monthLabel(month)}</h2>
        <button type="button" className="icon-button" aria-label={t('下个月')} disabled={month === thisMonth}
          onClick={() => show(addMonths(month, 1))}><Icon name="chevron" /></button>
      </div>
      {choices.length > 1 && (
        <div className="chips stats-currency" role="group" aria-label={t('货币')}>
          {choices.map((c) => (
            <button key={c} type="button" aria-pressed={c === currency} onClick={() => go(month, c)}>{CURRENCIES[c].label}</button>
          ))}
        </div>
      )}
      <div className="perch">
        <Peek mood={balanceSen < 0 ? 'worry' : 'happy'} />
        <dl className="month month-3">
          <div><dt>{t('收入')}</dt><dd>{rm(incomeSen)}</dd></div>
          <div><dt>{expenseSen < 0 ? t('净退款') : t('支出@total')}</dt><dd>{rm(Math.abs(expenseSen))}</dd></div>
          <div><dt>{balanceSen < 0 ? t('多花了') : t('结余')}</dt><dd>{rm(Math.abs(balanceSen))}</dd></div>
        </dl>
      </div>

      <section aria-label={t('支出分类')}>
        <div className="section-title"><h2>{t('钱花在哪')}</h2></div>
        {expenses.length === 0 ? <p className="muted">{t('这个月还没有支出。')}</p> : <CategoryBars totals={expenses} currency={currency} linkTo={linkTo} />}
      </section>
      {incomes.length > 0 && (
        <section aria-label={t('收入分类')}>
          <div className="section-title"><h2>{t('收入来源')}</h2></div>
          <CategoryBars totals={incomes} currency={currency} linkTo={linkTo} />
        </section>
      )}

      <section aria-label={t('每月变化')}>
        <div className="section-title"><h2>{t('每月变化')}</h2></div>
        <TrendChart months={trend} currency={currency} selected={month} onSelect={show} />
      </section>

      {trips.length > 0 && (
        <section aria-label={t('出行花费')}>
          <div className="section-title">
            <h2>{t('出行花费')}</h2>
            {trips.length > SHOWN_TRIPS && <Link to="/trips">{t('查看全部')}</Link>}
          </div>
          <div className="panel">
            {trips.slice(0, SHOWN_TRIPS).map(({ id, totals }) => (
              <Link key={id} className="row" to={`/trips/${id}`}>
                <span className="row-text">{tripById.get(id)!.name}</span><span className="money">{moneyList(totals)}</span>
              </Link>
            ))}
          </div>
          <p className="muted stats-tip">{t('整趟的花费，不分月份。')}</p>
        </section>
      )}
      <p className="muted stats-tip">{t('退款会减少支出。转账、余额调整、欠款和还款不算收支。')}</p>
    </Page>
  )
}
