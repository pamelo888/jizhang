import { useParams } from 'react-router'
import { CategoryBars } from '../components/CategoryBars'
import { Page } from '../components/Page'
import { RecordList } from '../components/RecordList'
import { expenseTotals } from '../domain/ledger'
import { CURRENCIES } from '../domain/currency'
import { categoryTotals, tripRecords } from '../domain/stats'
import { useLedger } from '../ui/LedgerContext'
import { t } from '../i18n/t'

export function TripPage() {
  const { id } = useParams()
  const { tripById, transactions, transactionById, mainCurrency, moneyList } = useLedger()
  const trip = tripById.get(id!)
  if (!trip) return <Page title={t('出行')} back="/trips"><p className="empty">{t('这趟出行已经不在了。')}</p></Page>
  const records = tripRecords(transactions, transactionById).get(trip.id) ?? []
  const totals = expenseTotals(records, mainCurrency)
  return (
    <Page title={trip.name} back="/trips">
      <section className="total" aria-label={t('整趟花费')}>
        <p className="muted">{t('整趟花费')}</p>
        <p className="total-amount">{moneyList(totals)}</p>
      </section>
      {records.length === 0 ? <p className="empty">{t('这趟还没有支出。')}</p> : (
        <>
          {totals.map(([currency]) => (
            <section key={currency} aria-label={t('{currency}的分类', { currency: CURRENCIES[currency].name })}>
              {totals.length > 1 && <div className="section-title"><h2>{CURRENCIES[currency].name}</h2></div>}
              <CategoryBars totals={categoryTotals(records, 'expense', transactionById, currency)} currency={currency}
                linkTo={(category) => `/records?${new URLSearchParams({ trip: trip.id, category, ...(totals.length > 1 && { currency }) })}`} />
            </section>
          ))}
          <div className="section-title"><h2>{t('明细')}</h2></div>
          <RecordList transactions={records} />
        </>
      )}
    </Page>
  )
}
