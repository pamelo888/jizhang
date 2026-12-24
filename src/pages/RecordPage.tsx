import { Link, useParams } from 'react-router'
import { restoreTransaction, trashTransaction } from '../actions/transactions'
import { FormError, Page } from '../components/Page'
import { SignedAmount } from '../components/RecordRow'
import { db } from '../db/db'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { dayLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'

export function RecordPage() {
  const { id } = useParams()
  const { transactions, categoryById, accountById, tripById } = useLedger()
  const { busy, error, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/records')
  const tx = transactions.find((t) => t.id === id)

  if (!tx) return <Page title="记录" back="/records"><p className="empty">这笔记录已经不在了。</p></Page>

  const category = categoryById.get(tx.categoryId!)
  const remove = async () => {
    if (await run(() => trashTransaction(db, tx.id))) {
      toast({ text: '已移到回收站', undo: () => restoreTransaction(db, tx.id) })
      goBack()
    }
  }

  return (
    <Page title={tx.type === 'income' ? '收入' : '支出'} back="/records">
      <div className="record-head">
        <span className="emoji" aria-hidden="true">{category?.icon}</span>
        <SignedAmount tx={tx} />
      </div>
      <dl className="status-list">
        <div><dt>分类</dt><dd>{category?.name}</dd></div>
        <div><dt>账户</dt><dd>{accountById.get(tx.accountId!)?.name}</dd></div>
        <div><dt>日期</dt><dd>{dayLabel(tx.date)}</dd></div>
        {tx.isOuting && <div><dt>出去玩</dt><dd>{(tx.tripId && tripById.get(tx.tripId)?.name) || '是'}</dd></div>}
        {tx.note && <div><dt>备注</dt><dd>{tx.note}</dd></div>}
      </dl>
      <FormError text={error} />
      <div className="button-row">
        <Link className="button primary" to={`/records/${tx.id}/edit`}>修改</Link>
        <button type="button" className="danger-text" disabled={busy} onClick={() => void remove()}>删除</button>
      </div>
    </Page>
  )
}
