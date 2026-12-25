import { useState } from 'react'
import { Link } from 'react-router'
import { DebtRow } from '../components/DebtRow'
import { Icon } from '../components/Icon'
import { Page } from '../components/Page'
import { todayInMalaysia } from '../domain/date'
import { sortCurrencies } from '../domain/currency'
import { debtsOf, debtTotals, type Debt } from '../domain/debts'
import { useLedger } from '../ui/LedgerContext'
import { t } from '../i18n/t'

export function DebtsPage() {
  const { transactions, mainCurrency, moneyList } = useLedger()
  const [showSettled, setShowSettled] = useState(false)
  const debts = debtsOf(transactions, todayInMalaysia())
  const open = debts.filter((d) => d.leftSen > 0)
  const settled = debts.filter((d) => d.leftSen === 0).reverse()
  const total = (owedToMe: boolean) => {
    const side = open.filter((d) => d.owedToMe === owedToMe)
    return moneyList(sortCurrencies(side.map((d) => d.tx.currency), mainCurrency).map((currency) => {
      const { owedToMeSen, iOweSen } = debtTotals(side, currency)
      return [currency, owedToMeSen + iOweSen]
    }))
  }

  return (
    <Page title={t('欠款清单')} back="/" action={
      <Link className="icon-button" to="/new?type=debt" aria-label={t('记一笔欠款')}><Icon name="plus" /></Link>
    }>
      {open.length === 0 && <p className="empty">{t('没有未结清的欠款。')}<br />{t('帮朋友付了钱，或向朋友借了钱，点右上角的 ＋ 记下来。')}</p>}
      <DebtSection title={t('朋友欠我')} total={total(true)} debts={open.filter((d) => d.owedToMe)} />
      <DebtSection title={t('我欠朋友')} total={total(false)} debts={open.filter((d) => !d.owedToMe)} />
      {open.length > 0 && <p className="muted debts-tip">{t('点开一笔，就可以记还款。')}</p>}
      {settled.length > 0 && !showSettled && (
        <button type="button" className="wide" onClick={() => setShowSettled(true)}>{t('显示已结清的 {count} 笔', { count: settled.length })}</button>
      )}
      {showSettled && <DebtSection title={t('已结清')} debts={settled} />}
    </Page>
  )
}

function DebtSection({ title, total, debts }: { title: string; total?: string; debts: Debt[] }) {
  if (debts.length === 0) return null
  return (
    <section aria-label={title}>
      <div className="section-title"><h2>{title}</h2>{total && <strong>{total}</strong>}</div>
      <div className="panel">{debts.map((debt) => <DebtRow key={debt.tx.id} debt={debt} />)}</div>
    </section>
  )
}
