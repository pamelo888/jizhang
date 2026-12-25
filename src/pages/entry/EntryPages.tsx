import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Page } from '../../components/Page'
import { todayInMalaysia } from '../../domain/date'
import { CURRENCIES } from '../../domain/currency'
import { debtsOf, isDebt, repaysOf, sumSettled } from '../../domain/debts'
import { refundsOf, sumSen } from '../../domain/ledger'
import { useLedger } from '../../ui/LedgerContext'
import { DebtForm } from './DebtForm'
import { defaultAccountIn, useDraft } from './fields'
import { IncomeExpenseForm } from './IncomeExpenseForm'
import { RefundForm } from './RefundForm'
import { RepayForm } from './RepayForm'
import { TransferForm } from './TransferForm'
import { rich, t } from '../../i18n/t'

const TABS = [['expense', '支出'], ['income', '收入'], ['transfer', '转账'], ['debt', '欠款']] as const

export function NewRecordPage() {
  const [params] = useSearchParams()
  const [type, setType] = useState<(typeof TABS)[number][0]>(params.get('type') === 'debt' ? 'debt' : 'expense')
  const { transactions } = useLedger()
  const openDebts = debtsOf(transactions, todayInMalaysia()).filter((d) => d.leftSen > 0).length
  const state = useDraft()
  const heading = (
    <div className="tabs" role="tablist" aria-label={t('类型')}>
      {TABS.map(([value, label]) => (
        <button key={value} type="button" role="tab" aria-selected={type === value} onClick={() => setType(value)}>{t(label)}</button>
      ))}
    </div>
  )
  return (
    <>
      {openDebts > 0 && <Link className="debt-hint" to="/debts">{t('有 {count} 笔欠款未结清', { count: openDebts })}</Link>}
      {type === 'transfer' ? <TransferForm heading={heading} state={state} />
        : type === 'debt' ? <DebtForm heading={heading} state={state} />
          : <IncomeExpenseForm key={type} type={type} heading={heading} state={state} />}
    </>
  )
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
          heading={<h1>{t(tx.type === 'income' ? '修改收入' : '修改支出')}</h1>} />
      )
    case 'transfer':
      return <TransferForm editing={tx} state={state} heading={<h1>{t('修改转账')}</h1>} />
    case 'refund':
      return <RefundForm expenseId={tx.originalTransactionId!} editing={tx} state={state} heading={<h1>{t('修改退款')}</h1>} />
    case 'lend':
    case 'borrow':
      return <DebtForm editing={tx} state={state} heading={<h1>{t('修改欠款')}</h1>} />
    case 'repay':
      return <RepayForm debtId={tx.originalTransactionId!} editing={tx} state={state} heading={<h1>{t('修改还款')}</h1>} />
    default:
      return <Missing />
  }
}

export function NewRefundPage() {
  const { id } = useParams()
  const { transactions, activeAccounts } = useLedger()
  const [original] = useState(() => transactions.find((t) => t.id === id && t.type === 'expense'))
  const state = useDraft(undefined, original && original.amountSen - sumSen(refundsOf(transactions, original.id)))
  if (!original) return <Missing />
  if (!activeAccounts.some((a) => a.currency === original.currency)) {
    const { name } = CURRENCIES[original.currency]
    return (
      <Page title={t('记退款')} back={`/records/${original.id}`}>
        <p className="empty">{rich('还没有{currency}账户可以收这笔退款。{add}，或把原来的支出金额改小。', {
            currency: name, add: <Link to="/accounts/new">{t('先添加一个')}</Link>,
          })}</p>
      </Page>
    )
  }
  return <RefundForm expenseId={original.id} state={state} heading={<h1>{t('记退款')}</h1>} />
}

export function NewRepayPage() {
  const { id } = useParams()
  const ledger = useLedger()
  const { transactions, accountById } = ledger
  const [debt] = useState(() => transactions.find((t) => t.id === id && isDebt(t) && t.forgivenAt === null))
  // 没有同一种货币的账户时，剩下的欠款会填在「抵掉」那一栏，付多少要自己填。
  const sameCurrency = debt && accountById.get(defaultAccountIn(ledger, debt.currency))!.currency === debt.currency
  const state = useDraft(undefined, sameCurrency ? debt.amountSen - sumSettled(repaysOf(transactions, debt.id)) : undefined)
  if (!debt) return <Missing />
  return <RepayForm debtId={debt.id} state={state} heading={<h1>{t('记还款')}</h1>} />
}

const Missing = () => <Page title={t('记录')} back="/records"><p className="empty">{t('这笔记录不能修改，或已经不在了。')}</p></Page>
