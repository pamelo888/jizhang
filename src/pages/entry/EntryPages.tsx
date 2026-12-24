import { useState } from 'react'
import { useParams } from 'react-router'
import { Page } from '../../components/Page'
import { refundsOf, sumSen } from '../../domain/ledger'
import { useLedger } from '../../ui/LedgerContext'
import { useDraft } from './fields'
import { IncomeExpenseForm } from './IncomeExpenseForm'
import { RefundForm } from './RefundForm'
import { TransferForm } from './TransferForm'

const TABS = [['expense', '支出'], ['income', '收入'], ['transfer', '转账']] as const

export function NewRecordPage() {
  const [type, setType] = useState<(typeof TABS)[number][0]>('expense')
  const state = useDraft()
  const heading = (
    <div className="tabs" role="tablist" aria-label="类型">
      {TABS.map(([value, label]) => (
        <button key={value} type="button" role="tab" aria-selected={type === value} onClick={() => setType(value)}>{label}</button>
      ))}
    </div>
  )
  return type === 'transfer'
    ? <TransferForm heading={heading} state={state} />
    : <IncomeExpenseForm key={type} type={type} heading={heading} state={state} />
}

export function EditRecordPage() {
  const { id } = useParams()
  const { transactions } = useLedger()
  // 只取打开时的样子；表单内容不会因为别的窗口改动而跳变。
  const [tx] = useState(() => transactions.find((t) => t.id === id))
  const state = useDraft(tx)
  if (!tx || tx.parentTransferId) return <Missing />
  switch (tx.type) {
    case 'expense':
    case 'income':
      return (
        <IncomeExpenseForm type={tx.type} editing={tx} state={state}
          heading={<h1>修改{tx.type === 'income' ? '收入' : '支出'}</h1>} />
      )
    case 'transfer':
      return <TransferForm editing={tx} state={state} heading={<h1>修改转账</h1>} />
    case 'refund':
      return <RefundForm expenseId={tx.originalTransactionId!} editing={tx} state={state} heading={<h1>修改退款</h1>} />
    default:
      return <Missing />
  }
}

export function NewRefundPage() {
  const { id } = useParams()
  const { transactions } = useLedger()
  const [original] = useState(() => transactions.find((t) => t.id === id && t.type === 'expense'))
  const state = useDraft(undefined, original && original.amountSen - sumSen(refundsOf(transactions, original.id)))
  if (!original) return <Missing />
  return <RefundForm expenseId={original.id} state={state} heading={<h1>记退款</h1>} />
}

const Missing = () => <Page title="记录" back="/records"><p className="empty">这笔记录不能修改，或已经不在了。</p></Page>
