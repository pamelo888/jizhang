import { Link } from 'react-router'
import type { Transaction } from '../db/types'
import { useLedger } from '../ui/LedgerContext'

/** 支出为负、收入为正，不只靠颜色分辨。 */
export function SignedAmount({ tx }: { tx: Transaction }) {
  const { amount, settings } = useLedger()
  const sign = settings.hideAmounts ? '' : tx.type === 'income' ? '+' : '-'
  return <span className={`money ${tx.type}`}>{sign}{amount(tx.amountSen)}</span>
}

export function RecordRow({ tx, showDate }: { tx: Transaction; showDate?: string }) {
  const { categoryById, accountById, tripById } = useLedger()
  const category = categoryById.get(tx.categoryId!)
  const trip = tx.tripId ? tripById.get(tx.tripId)?.name : undefined
  const details = [
    showDate,
    accountById.get(tx.accountId!)?.name,
    trip ?? (tx.isOuting && category?.systemKey !== 'play' ? '出去玩' : undefined),
    tx.note,
  ].filter(Boolean).join(' · ')

  return (
    <Link className="row" to={`/records/${tx.id}`}>
      <span className="emoji" aria-hidden="true">{category?.icon}</span>
      <span className="row-text">
        <span>{category?.name}</span>
        <small>{details}</small>
      </span>
      <SignedAmount tx={tx} />
    </Link>
  )
}
