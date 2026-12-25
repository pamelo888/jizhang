import { useState } from 'react'
import { Link } from 'react-router'
import { deleteTrip, renameTrip } from '../actions/trips'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import type { Transaction, Trip } from '../db/types'
import { expenseTotals } from '../domain/ledger'
import { tripRecords } from '../domain/stats'
import { useLedger } from '../ui/LedgerContext'
import { useAction, useToast } from '../ui/Toast'

export function TripsPage() {
  const { trips, transactions, transactionById } = useLedger()
  const records = tripRecords(transactions, transactionById)
  return (
    <Page title="出行名称" back="/settings">
      {trips.length === 0
        ? <p className="empty">记支出时打开「出去玩」，就可以填出行名称。</p>
        : (
          <ul className="plain-list">
            {[...trips].sort((a, b) => b.createdAt - a.createdAt).map((trip) => (
              <TripRow key={trip.id} trip={trip} records={records.get(trip.id) ?? []} />
            ))}
          </ul>
        )}
    </Page>
  )
}

function TripRow({ trip, records }: { trip: Trip; records: Transaction[] }) {
  const { mainCurrency, moneyList } = useLedger()
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view')
  const [name, setName] = useState(trip.name)
  const { busy, error, run } = useAction()
  const toast = useToast()

  const rename = async () => {
    if (await run(() => renameTrip(db, trip.id, name))) setMode('view')
  }
  const remove = async () => {
    if (await run(() => deleteTrip(db, trip.id))) toast({ text: `已删除「${trip.name}」，支出都还在` })
  }

  return (
    <li className="panel list-item">
      {mode === 'rename' ? (
        <form className="button-row" onSubmit={(event) => { event.preventDefault(); void rename() }}>
          <input aria-label="出行名称" autoFocus maxLength={20} value={name} onChange={(event) => setName(event.target.value)} />
          <button type="submit" className="primary" disabled={busy}>保存</button>
          <button type="button" onClick={() => { setMode('view'); setName(trip.name) }}>取消</button>
        </form>
      ) : (
        <>
          <p>
            <Link to={`/trips/${trip.id}`}>{trip.name}</Link>
            <small>{records.filter((t) => t.type === 'expense').length} 笔支出，共 {moneyList(expenseTotals(records, mainCurrency))}</small>
          </p>
          {mode === 'delete' ? (
            <>
              <p className="muted">只删除名称，支出不会删除。</p>
              <div className="button-row">
                <button type="button" className="button-danger" disabled={busy} onClick={() => void remove()}>确认删除</button>
                <button type="button" onClick={() => setMode('view')}>取消</button>
              </div>
            </>
          ) : (
            <div className="button-row">
              <button type="button" onClick={() => setMode('rename')}>改名</button>
              <button type="button" className="danger-text" onClick={() => setMode('delete')}>删除</button>
            </div>
          )}
        </>
      )}
      <FormError text={error} />
    </li>
  )
}
