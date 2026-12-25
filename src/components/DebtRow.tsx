import { Link } from 'react-router'
import type { Debt } from '../domain/debts'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'
import { t } from '../i18n/t'

const LATE_DAYS = 7

export function DebtRow({ debt }: { debt: Debt }) {
  const { personById, categoryById, money, amount } = useLedger()
  const { tx, owedToMe, paidSen, leftSen, days } = debt
  const person = personById.get(debt.personId)!.name
  const settled = leftSen === 0
  const late = !settled && days > LATE_DAYS
  const about = [
    tx.type === 'expense' ? t('帮我付{category}', { category: categoryById.get(tx.categoryId!)!.name }) : '',
    tx.note,
    settled ? (tx.forgivenAt !== null ? t('不用还了') : t('已还清')) : '',
    !settled && paidSen > 0 ? t('共 {total}，已还 {paid}', { total: money(tx.amountSen, tx.currency), paid: money(paidSen, tx.currency) }) : '',
  ].filter(Boolean).join(' · ')
  return (
    <Link className="row" to={`/records/${tx.id}`}>
      <span className="row-text">
        <span>{owedToMe ? t('{person}欠我', { person }) : t('我欠{person}', { person })}</span>
        <small>
          {dayLabel(tx.date)}
          {!settled && days > 0 && <> · <span className={late ? 'late' : undefined}>{t('已经 {days} 天', { days })}</span></>}
          {about && ` · ${about}`}
        </small>
      </span>
      <span className="money">{amount(settled ? tx.amountSen : leftSen, tx.currency)}</span>
    </Link>
  )
}
