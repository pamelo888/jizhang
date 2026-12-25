import { Link } from 'react-router'
import type { Transaction } from '../db/types'
import { describe } from '../ui/describe'
import { useLedger } from '../ui/LedgerContext'
import { PhotoThumb } from '../ui/photos'

/** 带正负号的金额，不只靠颜色分辨。 */
export function SignedAmount({ tx, accountId }: { tx: Transaction; accountId?: string }) {
  const ledger = useLedger()
  const { sign } = describe(tx, ledger, accountId)
  return (
    <span className={sign === '+' ? 'money plus' : 'money'}>
      {ledger.settings.hideAmounts ? '' : sign}{ledger.amount(Math.abs(tx.amountSen))}
    </span>
  )
}

export function RecordRow({ tx, showDate, accountId }: { tx: Transaction; showDate?: string; accountId?: string }) {
  const { icon, color, title, details, linkId } = describe(tx, useLedger(), accountId)
  return (
    <Link className="row" to={`/records/${linkId}`}>
      <span className="emoji" style={{ '--tint': color }} aria-hidden="true">{icon}</span>
      <span className="row-text">
        <span>{title}</span>
        <small>{[showDate, ...details].filter(Boolean).join(' · ')}</small>
      </span>
      {tx.photoIds.length > 0 && (
        <span className="row-photo">
          <PhotoThumb id={tx.photoIds[0]!} alt="照片" />
          {tx.photoIds.length > 1 && <b>{tx.photoIds.length}<span className="sr-only"> 张</span></b>}
        </span>
      )}
      <SignedAmount tx={tx} accountId={accountId} />
    </Link>
  )
}
