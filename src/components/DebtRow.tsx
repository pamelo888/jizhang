import { Link } from 'react-router'
import type { Debt } from '../domain/debts'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'

const LATE_DAYS = 7

export function DebtRow({ debt }: { debt: Debt }) {
  const { personById, categoryById, rm, amount } = useLedger()
  const { tx, owedToMe, paidSen, leftSen, days } = debt
  const person = personById.get(debt.personId)!.name
  const settled = leftSen === 0
  const late = !settled && days > LATE_DAYS
  const about = [
    tx.type === 'expense' ? `帮我付${categoryById.get(tx.categoryId!)!.name}` : '',
    tx.note,
    settled ? (tx.forgivenAt !== null ? '不用还了' : '已还清') : '',
    !settled && paidSen > 0 ? `共 ${rm(tx.amountSen)}，已还 ${rm(paidSen)}` : '',
  ].filter(Boolean).join(' · ')
  return (
    <Link className="row" to={`/records/${tx.id}`}>
      <span className="row-text">
        <span>{owedToMe ? `${person}欠我` : `我欠${person}`}</span>
        <small>
          {dayLabel(tx.date)}
          {!settled && days > 0 && <> · <span className={late ? 'late' : undefined}>已经 {days} 天</span></>}
          {about && ` · ${about}`}
        </small>
      </span>
      <span className="money">{amount(settled ? tx.amountSen : leftSen)}</span>
    </Link>
  )
}
