import { useState } from 'react'
import { purgeTransaction, restoreTransaction, TRASH_DAYS, trashDaysLeft } from '../actions/transactions'
import { FormError, Page } from '../components/Page'
import { SignedAmount } from '../components/RecordRow'
import { db } from '../db/db'
import type { Transaction } from '../db/types'
import { describe } from '../ui/describe'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { t } from '../i18n/t'

export function TrashPage() {
  const { allTransactions } = useLedger()
  const trashed = allTransactions
    .filter((t) => t.deletedAt !== null && t.parentTransferId === null)
   .sort((a, b) => b.deletedAt! - a.deletedAt!)
  return (
    <Page title={t('回收站')} back="/settings">
      <p className="muted">{t('删除的记录保留 {days} 天，之后自动清除。', { days: TRASH_DAYS })}</p>
      {trashed.length === 0
        ? <p className="empty">{t('回收站是空的。')}</p>
        : <ul className="plain-list">{trashed.map((tx) => <TrashRow key={tx.id} tx={tx} />)}</ul>}
    </Page>
  )
}

function TrashRow({ tx }: { tx: Transaction }) {
  const { icon, title, details } = describe(tx, useLedger())
  const [confirming, setConfirming] = useState(false)
  const { busy, error, run } = useAction()
  const toast = useToast()

  const restore = async () => {
    if (await run(() => restoreTransaction(db, tx.id))) toast({ text: t('已恢复') })
  }

  return (
    <li className="panel list-item">
      <div className="trash-main">
        <p>
          {icon} {title}
          <small>{[dayLabel(tx.date), ...details].filter(Boolean).join(' · ')}</small>
          <small>{t('还剩 {days} 天', { days: trashDaysLeft(tx.deletedAt!) })}</small>
        </p>
        <SignedAmount tx={tx} />
      </div>
      {confirming ? (
        <div className="button-row">
          <button type="button" className="button-danger" disabled={busy}
            onClick={() => void run(() => purgeTransaction(db, tx.id))}>{t('永久删除')}</button>
          <button type="button" onClick={() => setConfirming(false)}>{t('取消')}</button>
        </div>
      ) : (
        <div className="button-row">
          <button type="button" disabled={busy} onClick={() => void restore()}>{t('恢复')}</button>
          <button type="button" className="danger-text" onClick={() => setConfirming(true)}>{t('永久删除')}</button>
        </div>
      )}
      <FormError text={error} />
    </li>
  )
}
