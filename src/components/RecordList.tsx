import { useMemo, useState } from 'react'
import type { Transaction } from '../db/types'
import { newestFirst } from '../domain/ledger'
import { dayLabel } from '../ui/text'
import { RecordRow } from './RecordRow'
import { t } from '../i18n/t'

const PAGE_SIZE = 100

/** 按日期分组的记录，新的在前；记录很多时分批显示。 */
export function RecordList({ transactions, accountId }: { transactions: Transaction[]; accountId?: string }) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const days = useMemo(() => {
    const groups = new Map<string, Transaction[]>()
    for (const tx of [...transactions].sort(newestFirst).slice(0, limit)) {
      groups.set(tx.date, [...(groups.get(tx.date) ?? []), tx])
    }
    return [...groups]
  }, [transactions, limit])

  return (
    <>
      {days.map(([date, items]) => (
        <section key={date} className="day">
          <h2>{dayLabel(date)}</h2>
          <div className="panel">{items.map((tx) => <RecordRow key={tx.id} tx={tx} accountId={accountId} />)}</div>
        </section>
      ))}
      {transactions.length > limit && (
        <button type="button" className="wide" onClick={() => setLimit(limit + PAGE_SIZE)}>{t('显示更早的记录')}</button>
      )}
    </>
  )
}
