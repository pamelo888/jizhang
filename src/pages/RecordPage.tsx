import type { ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { restoreTransaction, trashTransaction } from '../actions/transactions'
import { FormError, Page } from '../components/Page'
import { RecordRow, SignedAmount } from '../components/RecordRow'
import { db } from '../db/db'
import type { Transaction, TransactionType } from '../db/types'
import { refundsOf, sumSen } from '../domain/ledger'
import { describe } from '../ui/describe'
import { useLedger } from '../ui/LedgerContext'
import { PhotoThumb } from '../ui/photos'
import { useGoBack } from '../ui/navigation'
import { dayLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'

const TITLES: Partial<Record<TransactionType, string>> = {
  expense: '支出', income: '收入', transfer: '转账', refund: '退款', adjustment: '余额调整',
}

export function RecordPage() {
  const { id } = useParams()
  const ledger = useLedger()
  const { busy, error, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/records')
  const tx = ledger.transactions.find((t) => t.id === id)

  if (!tx) return <Page title="记录" back="/records"><p className="empty">这笔记录已经不在了。</p></Page>
  if (tx.parentTransferId) return <Navigate to={`/records/${tx.parentTransferId}`} replace />

  const refunds = refundsOf(ledger.transactions, tx.id)
  const refundLeft = tx.type === 'expense' ? tx.amountSen - sumSen(refunds) : 0
  const remove = async () => {
    if (await run(() => trashTransaction(db, tx.id))) {
      toast({ text: '已移到回收站', action: { label: '撤销', run: () => restoreTransaction(db, tx.id) } })
      goBack()
    }
  }

  return (
    <Page title={TITLES[tx.type] ?? '记录'} back="/records">
      <div className="record-head">
        <span className="emoji" aria-hidden="true">{describe(tx, ledger).icon}</span>
        <SignedAmount tx={tx} />
      </div>
      <dl className="status-list">
        {fieldsOf(tx).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>

      {tx.photoIds.length > 0 && (
        <section className="record-photos" aria-label="照片">
          {tx.photoIds.map((photoId, index) => (
            <Link key={photoId} to={`/records/${tx.id}/photos/${photoId}`}><PhotoThumb id={photoId} alt={`第 ${index + 1} 张照片`} /></Link>
          ))}
        </section>
      )}

      {refunds.length > 0 && (
        <section>
          <div className="section-title">
            <h2>退款</h2>
            <span className="muted">已退 {ledger.rm(sumSen(refunds))}，还能退 {ledger.rm(refundLeft)}</span>
          </div>
          <div className="panel">{refunds.map((r) => <RecordRow key={r.id} tx={r} showDate={dayLabel(r.date)} />)}</div>
        </section>
      )}

      <FormError text={error} />
      <div className="button-row record-actions">
        {tx.type !== 'adjustment' && <Link className="button primary" to={`/records/${tx.id}/edit`}>修改</Link>}
        {refundLeft > 0 && <Link className="button" to={`/records/${tx.id}/refund`}>记退款</Link>}
        <button type="button" className="danger-text" disabled={busy} onClick={() => void remove()}>删除</button>
      </div>
      {tx.type === 'adjustment' && <p className="muted">余额调整不能修改。数字不对的话，删除后重新对账。</p>}
    </Page>
  )

  function fieldsOf(record: Transaction): [string, ReactNode][] {
    const { accountById, categoryById, tripById, transactionById, transactions, rm } = ledger
    const name = (accountId: string | null) => {
      const account = accountId ? accountById.get(accountId) : undefined
      return account && `${account.name}${account.archivedAt !== null ? '（已归档）' : ''}`
    }
    const rows: [string, ReactNode][] = []
    if (record.type === 'transfer') {
      const fee = transactions.find((t) => t.parentTransferId === record.id)
      rows.push(['从', name(record.accountId)], ['到', name(record.toAccountId)])
      if (fee) rows.push(['手续费', rm(fee.amountSen)])
    } else {
      if (record.type === 'refund') {
        const original = transactionById.get(record.originalTransactionId!)!
        rows.push(['原来的支出', (
          <Link to={`/records/${original.id}`}>{describe(original, ledger).title} {rm(original.amountSen)}</Link>
        )])
      } else if (record.categoryId) {
        rows.push(['分类', categoryById.get(record.categoryId)?.name])
      }
      rows.push(['账户', name(record.accountId)])
    }
    rows.push(['日期', dayLabel(record.date)])
    if (record.isOuting) rows.push(['出去玩', (record.tripId && tripById.get(record.tripId)?.name) || '是'])
    if (record.note) rows.push(['备注', record.note])
    return rows
  }
}
