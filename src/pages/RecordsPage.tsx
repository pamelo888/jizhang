import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Page } from '../components/Page'
import { RecordList } from '../components/RecordList'
import { CURRENCIES, type Currency } from '../domain/currency'
import { monthOf, todayInMalaysia } from '../domain/date'
import { spendingCurrencies, summarize } from '../domain/ledger'
import { addMonths, EMPTY_FILTERS, filterTransactions, monthRange, type Filters } from '../domain/stats'
import { Peek } from '../themes/art'
import { useLedger } from '../ui/LedgerContext'
import { rich, t } from '../i18n/t'

const TYPES = [
  ['expense', '支出'], ['income', '收入'], ['transfer', '转账'], ['refund', '退款'], ['lend', '朋友欠我'],
  ['borrow', '我欠朋友'], ['repay', '还款'], ['adjustment', '余额调整'],
] as const

const KEYS = Object.keys(EMPTY_FILTERS) as (keyof Filters)[]

const readFilters = (params: URLSearchParams): Filters =>
  Object.fromEntries(KEYS.map((key) => [key, params.get(key) ?? ''])) as Filters

const writeFilters = (filters: Filters) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''))

/** 筛选条件也放在网址里：看完一笔返回时还在，统计页也能直接带条件过来。 */
export function RecordsPage() {
  const ledger = useLedger()
  const { transactions, transactionById, accountById, categoryById, tripById, personById, mainCurrency, moneyList } = ledger
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  // 打字时以这里为准；网址更新得慢一步，直接绑定会打乱中文输入。
  const [filters, setFilters] = useState(() => readFilters(params))
  const [open, setOpen] = useState(false)

  const change = (changes: Partial<Filters>) => {
    const next = { ...filters, ...changes }
    setFilters(next)
    setParams(writeFilters(next), { replace: true, state: { typed: true } })
  }
  const typed = (location.state as { typed?: boolean } | null)?.typed === true
  // 不是自己改的网址，例如再点一次导航的「明细」，就照网址重来。
  useEffect(() => { if (!typed) setFilters(readFilters(new URLSearchParams(location.search))) }, [typed, location.key, location.search])

  const filtered = useMemo(() => filterTransactions(transactions, filters, transactionById, {
    account: (id) => accountById.get(id ?? '')?.name,
    category: (id) => categoryById.get(id ?? '')?.name,
    trip: (id) => tripById.get(id ?? '')?.name,
    person: (id) => personById.get(id ?? '')?.name,
    currency: (id) => accountById.get(id ?? '')?.currency,
  }), [transactions, filters, transactionById, accountById, categoryById, tripById, personById])
  const totals = useMemo(() => spendingCurrencies(filtered, mainCurrency)
    .map((currency) => ({ currency, ...summarize(filtered, currency) })), [filtered, mainCurrency])
  const listOf = (key: 'expenseSen' | 'incomeSen') => {
    const shown = totals.length > 1 ? totals.filter((t) => t[key] !== 0) : totals
    return moneyList(shown.map((t) => [t.currency, Math.abs(t[key])]))
  }
  const refunded = totals.length === 1 && totals[0]!.expenseSen < 0

  const active = KEYS.filter((key) => filters[key] !== '').length
  const chosen = active - (filters.q === '' ? 0 : 1)

  return (
    <Page title={t('明细')} action={<Link className="button" to="/album">{t('美食相册')}</Link>}>
      {transactions.length === 0 ? <p className="empty">{rich('还没有记录，{add}吧。', { add: <Link to="/new">{t('记下第一笔')}</Link> })}</p> : (
        <>
          <div className="search">
            <input type="search" aria-label={t('搜索')} placeholder={t('搜索备注、分类、账户、朋友')} value={filters.q}
              onChange={(event) => change({ q: event.target.value })} />
            <button type="button" aria-expanded={open} aria-pressed={chosen > 0} onClick={() => setOpen(!open)}>
              {t('筛选')}{chosen > 0 && ` ${chosen}`}
            </button>
          </div>
          {open && <FilterPanel filters={filters} change={change} />}
          {active > 0 && (
            <div className="filter-result" role="status">
              <p>
                {t('共 {count} 笔', { count: filtered.length })}
                <small>{refunded ? t('净退款') : t('支出@total')} {listOf('expenseSen')} · {t('收入')} {listOf('incomeSen')}</small>
              </p>
              <button type="button" onClick={() => change(EMPTY_FILTERS)}>{t('清除条件')}</button>
            </div>
          )}
          {filtered.length === 0
            ? <p className="empty">{t('没有符合的记录。')}</p>
            : <div className="perch perch-list"><Peek mood="happy" /><RecordList transactions={filtered} /></div>}
        </>
      )}
    </Page>
  )
}

function FilterPanel({ filters, change }: { filters: Filters; change: (changes: Partial<Filters>) => void }) {
  const { accounts, categories, trips, people, currencies } = useLedger()
  // 有几种货币时，金额不分货币，照数字比较。
  const only = (filters.currency as Currency) || (currencies.length === 1 ? currencies[0]! : null)
  const unit = only ? t('（{symbol}）', { symbol: CURRENCIES[only].symbol }) : ''
  const thisMonth = monthRange(monthOf(todayInMalaysia()))
  const lastMonth = monthRange(addMonths(monthOf(todayInMalaysia()), -1))
  const isRange = (range: { from: string; to: string }) => filters.from === range.from && filters.to === range.to
  const toggle = (range: { from: string; to: string }) => change(isRange(range) ? { from: '', to: '' } : range)

  const select = (label: string, key: keyof Filters, options: ReactNode) => (
    <label className="field">{label}
      <select value={filters[key]} onChange={(event) => change({ [key]: event.target.value })}>
        <option value="">{t('不限')}</option>
        {options}
      </select>
    </label>
  )
  const named = (items: { id: string; name: string; archivedAt?: number | null }[]) => items.map((item) => (
    <option key={item.id} value={item.id}>{item.name}{item.archivedAt ? t('（已归档）') : ''}</option>
  ))

  return (
    <div className="panel filters">
      <div className="chips">
        <button type="button" aria-pressed={isRange(thisMonth)} onClick={() => toggle(thisMonth)}>{t('本月')}</button>
        <button type="button" aria-pressed={isRange(lastMonth)} onClick={() => toggle(lastMonth)}>{t('上个月')}</button>
        <button type="button" aria-pressed={filters.outing !== ''} onClick={() => change({ outing: filters.outing ? '' : '1' })}>{t('出去玩')}</button>
      </div>
      <div className="filter-grid">
        {select(t('分类@one'), 'category', (
          <>
            <optgroup label={t('支出')}>{named(categories.filter((c) => c.kind === 'expense'))}</optgroup>
            <optgroup label={t('收入')}>{named(categories.filter((c) => c.kind === 'income'))}</optgroup>
          </>
        ))}
        {select(t('账户@one'), 'account', named(accounts))}
        {select(t('类型'), 'type', TYPES.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>))}
        {currencies.length > 1 && select(t('货币'), 'currency', currencies.map((c) => <option key={c} value={c}>{CURRENCIES[c].label}</option>))}
        {people.length > 0 && select(t('朋友@one'), 'person', named(people))}
        {trips.length > 0 && select(t('出行'), 'trip', named(trips))}
      </div>
      <div className="filter-grid">
        <label className="field">{t('从哪天')}
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => change({ from: event.target.value })} />
        </label>
        <label className="field">{t('到哪天')}
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => change({ to: event.target.value })} />
        </label>
        <label className="field">{t('最少')}{unit}
          <input inputMode="decimal" autoComplete="off" value={filters.min} onChange={(event) => change({ min: event.target.value })} />
        </label>
        <label className="field">{t('最多')}{unit}
          <input inputMode="decimal" autoComplete="off" value={filters.max} onChange={(event) => change({ max: event.target.value })} />
        </label>
      </div>
    </div>
  )
}
