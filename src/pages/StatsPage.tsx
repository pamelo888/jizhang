import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CategoryBars } from '../components/CategoryBars'
import { Icon } from '../components/Icon'
import { Page } from '../components/Page'
import { TrendChart } from '../components/TrendChart'
import { monthOf, todayInMalaysia } from '../domain/date'
import { summarize } from '../domain/ledger'
import { addMonths, categoryTotals, monthRange, tripRecords } from '../domain/stats'
import { Peek } from '../themes/art'
import { useLedger } from '../ui/LedgerContext'
import { monthLabel } from '../ui/text'

const TREND_MONTHS = 6
const SHOWN_TRIPS = 3

/** 月份放在网址里，看完明细返回时不会变。 */
export function StatsPage() {
  const { transactions, transactionById, tripById, rm } = useLedger()
  const [params, setParams] = useSearchParams()
  const thisMonth = monthOf(todayInMalaysia())
  const asked = params.get('month') ?? ''
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked < thisMonth ? asked : thisMonth
  const show = (next: string) => setParams(next === thisMonth ? {} : { month: next }, { replace: true })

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
      id, sen: summarize(records).expenseSen, last: records.reduce((max, t) => (t.date > max ? t.date : max), ''),
    }))
    .sort((a, b) => (a.last < b.last ? 1 : -1)), [transactions, transactionById])

  const records = byMonth.get(month) ?? []
  const { expenseSen, incomeSen } = summarize(records)
  const balanceSen = incomeSen - expenseSen
  const expenses = categoryTotals(records, 'expense', transactionById)
  const incomes = categoryTotals(records, 'income', transactionById)
  // 图停在最近 6 个月；看更早的月份时才往前移。
  const last = month > addMonths(thisMonth, -TREND_MONTHS) ? thisMonth : month
  const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
    const m = addMonths(last, i - TREND_MONTHS + 1)
    return { month: m, ...summarize(byMonth.get(m) ?? []) }
  })
  const range = monthRange(month)
  const linkTo = (category: string) => `/records?${new URLSearchParams({ category, ...range })}`

  return (
    <Page title="统计">
      <div className="month-switch">
        <button type="button" className="icon-button" aria-label="上个月" onClick={() => show(addMonths(month, -1))}><Icon name="back" /></button>
        <h2 aria-live="polite">{monthLabel(month)}</h2>
        <button type="button" className="icon-button" aria-label="下个月" disabled={month === thisMonth}
          onClick={() => show(addMonths(month, 1))}><Icon name="chevron" /></button>
      </div>
      <div className="perch">
        <Peek mood={balanceSen < 0 ? 'worry' : 'happy'} />
        <dl className="month month-3">
          <div><dt>收入</dt><dd>{rm(incomeSen)}</dd></div>
          <div><dt>{expenseSen < 0 ? '净退款' : '支出'}</dt><dd>{rm(Math.abs(expenseSen))}</dd></div>
          <div><dt>{balanceSen < 0 ? '多花了' : '结余'}</dt><dd>{rm(Math.abs(balanceSen))}</dd></div>
        </dl>
      </div>

      <section aria-label="支出分类">
        <div className="section-title"><h2>钱花在哪</h2></div>
        {expenses.length === 0 ? <p className="muted">这个月还没有支出。</p> : <CategoryBars totals={expenses} linkTo={linkTo} />}
      </section>
      {incomes.length > 0 && (
        <section aria-label="收入分类">
          <div className="section-title"><h2>收入来源</h2></div>
          <CategoryBars totals={incomes} linkTo={linkTo} />
        </section>
      )}

      <section aria-label="每月变化">
        <div className="section-title"><h2>每月变化</h2></div>
        <TrendChart months={trend} selected={month} onSelect={show} />
      </section>

      {trips.length > 0 && (
        <section aria-label="出行花费">
          <div className="section-title">
            <h2>出行花费</h2>
            {trips.length > SHOWN_TRIPS && <Link to="/trips">查看全部</Link>}
          </div>
          <div className="panel">
            {trips.slice(0, SHOWN_TRIPS).map(({ id, sen }) => (
              <Link key={id} className="row" to={`/trips/${id}`}>
                <span className="row-text">{tripById.get(id)!.name}</span><span className="money">{rm(sen)}</span>
              </Link>
            ))}
          </div>
          <p className="muted stats-tip">整趟的花费，不分月份。</p>
        </section>
      )}
      <p className="muted stats-tip">退款会减少支出。转账、余额调整、欠款和还款不算收支。</p>
    </Page>
  )
}
