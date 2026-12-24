import { useParams } from 'react-router'
import { CategoryBars } from '../components/CategoryBars'
import { Page } from '../components/Page'
import { RecordList } from '../components/RecordList'
import { summarize } from '../domain/ledger'
import { categoryTotals, tripRecords } from '../domain/stats'
import { useLedger } from '../ui/LedgerContext'

export function TripPage() {
  const { id } = useParams()
  const { tripById, transactions, transactionById, rm } = useLedger()
  const trip = tripById.get(id!)
  if (!trip) return <Page title="出行" back="/trips"><p className="empty">这趟出行已经不在了。</p></Page>
  const records = tripRecords(transactions, transactionById).get(trip.id) ?? []
  const totals = categoryTotals(records, 'expense', transactionById)
  return (
    <Page title={trip.name} back="/trips">
      <section className="total" aria-label="整趟花费">
        <p className="muted">整趟花费</p>
        <p className="total-amount">{rm(summarize(records).expenseSen)}</p>
      </section>
      {records.length === 0 ? <p className="empty">这趟还没有支出。</p> : (
        <>
          <CategoryBars totals={totals} linkTo={(category) => `/records?${new URLSearchParams({ trip: trip.id, category })}`} />
          <div className="section-title"><h2>明细</h2></div>
          <RecordList transactions={records} />
        </>
      )}
    </Page>
  )
}
