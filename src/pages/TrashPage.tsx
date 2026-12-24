import { useState } from 'react'
import { purgeTransaction, restoreTransaction, TRASH_DAYS, trashDaysLeft } from '../actions/transactions'
import { FormError, Page } from '../components/Page'
import { SignedAmount } from '../components/RecordRow'
import { db } from '../db/db'
import type { Transaction } from '../db/types'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'

export function TrashPage() {
  const { allTransactions } = useLedger()
  const trashed = allTransactions.filter((t) => t.deletedAt !== null).sort((a, b) => b.deletedAt! - a.deletedAt!)
  return (
    <Page title="回收站" back="/settings">
      <p className="muted">删除的记录保留 {TRASH_DAYS} 天，之后自动清除。</p>
      {trashed.length === 0
        ? <p className="empty">回收站是空的。</p>
        : <ul className="plain-list">{trashed.map((tx) => <TrashRow key={tx.id} tx={tx} />)}</ul>}
    </Page>
  )
}

function TrashRow({ tx }: { tx: Transaction }) {
  const { categoryById, accountById } = useLedger()
  const [confirming, setConfirming] = useState(false)
  const { busy, error, run } = useAction()
  const toast = useToast()
  const category = categoryById.get(tx.categoryId!)

  const restore = async () => {
    if (await run(() => restoreTransaction(db, tx.id))) toast({ text: '已恢复' })
  }

  return (
    <li className="panel list-item">
      <div className="trash-main">
        <p>
          {category?.icon} {category?.name}
          <small>{[dayLabel(tx.date), accountById.get(tx.accountId!)?.name, tx.note].filter(Boolean).join(' · ')}</small>
          <small>还剩 {trashDaysLeft(tx.deletedAt!)} 天</small>
        </p>
        <SignedAmount tx={tx} />
      </div>
      {confirming ? (
        <div className="button-row">
          <button type="button" className="button-danger" disabled={busy}
            onClick={() => void run(() => purgeTransaction(db, tx.id))}>永久删除</button>
          <button type="button" onClick={() => setConfirming(false)}>取消</button>
        </div>
      ) : (
        <div className="button-row">
          <button type="button" disabled={busy} onClick={() => void restore()}>恢复</button>
          <button type="button" className="danger-text" onClick={() => setConfirming(true)}>永久删除</button>
        </div>
      )}
      <FormError text={error} />
    </li>
  )
}
