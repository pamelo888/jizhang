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
import { t } from '../i18n/t'

export function TripsPage() {
  const { trips, transactions, transactionById } = useLedger()
  const records = tripRecords(transactions, transactionById)
  return (
    <Page title={t('出行名称@many')} back="/settings">
      {trips.length === 0
        ? <p className="empty">{t('记支出时打开「出去玩」，就可以填出行名称。')}</p>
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
    if (await run(() => deleteTrip(db, trip.id))) toast({ text: t('已删除「{trip}」，支出都还在', { trip: trip.name }) })
  }

  return (
    <li className="panel list-item">
      {mode === 'rename' ? (
        <form className="button-row" onSubmit={(event) => { event.preventDefault(); void rename() }}>
          <input aria-label={t('出行名称')} autoFocus maxLength={20} value={name} onChange={(event) => setName(event.target.value)} />
          <button type="submit" className="primary" disabled={busy}>{t('保存')}</button>
          <button type="button" onClick={() => { setMode('view'); setName(trip.name) }}>{t('取消')}</button>
        </form>
      ) : (
        <>
          <p>
            <Link to={`/trips/${trip.id}`}>{trip.name}</Link>
            <small>{t('{count} 笔支出，共 {amount}', { count: records.filter((t) => t.type === 'expense').length, amount: moneyList(expenseTotals(records, mainCurrency)) })}</small>
          </p>
          {mode === 'delete' ? (
            <>
              <p className="muted">{t('只删除名称，支出不会删除。')}</p>
              <div className="button-row">
                <button type="button" className="button-danger" disabled={busy} onClick={() => void remove()}>{t('确认删除')}</button>
                <button type="button" onClick={() => setMode('view')}>{t('取消')}</button>
              </div>
            </>
          ) : (
            <div className="button-row">
              <button type="button" onClick={() => setMode('rename')}>{t('改名')}</button>
              <button type="button" className="danger-text" onClick={() => setMode('delete')}>{t('删除')}</button>
            </div>
          )}
        </>
      )}
      <FormError text={error} />
    </li>
  )
}
