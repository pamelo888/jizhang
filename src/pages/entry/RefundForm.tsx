import { useState, type ReactNode } from 'react'
import { createRefund, updateRefund } from '../../actions/refunds'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { refundsOf, sumSen } from '../../domain/ledger'
import { parseAmount } from '../../domain/money'
import { describe } from '../../ui/describe'
import { useLedger } from '../../ui/LedgerContext'
import { dayInText } from '../../ui/text'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, DateNote, defaultAccountIn, Notices, selectableAccounts, type DraftState,
} from './fields'
import { useSave } from './useSave'
import { rich, t } from '../../i18n/t'

export function RefundForm({ expenseId, heading, state, editing }: {
  expenseId: string
  heading: ReactNode
  state: DraftState
  editing?: Transaction
}) {
  const ledger = useLedger()
  const { transactions, transactionById, activeAccounts, accountById, money } = ledger
  const { draft, change } = state
  const original = transactionById.get(expenseId)!
  const [accountId, setAccountId] = useState(() => editing?.accountId
    ?? (activeAccounts.some((a) => a.id === original.accountId) ? original.accountId! : defaultAccountIn(ledger, original.currency)))
  const { busy, error, setError, save } = useSave(draft)
  const left = original.amountSen - sumSen(refundsOf(transactions, expenseId).filter((t) => t.id !== draft.id))

  const amount = parseAmount(draft.amountText)
  const pending = (amountSen: number) => [{ type: 'refund' as const, amountSen, accountId, originalTransactionId: expenseId }]
  const notices = balanceNotices(ledger, draft.id, draft.date, [accountId], amount.ok ? pending(amount.sen) : null)

  const submit = () => save([accountId], (amountSen) => {
    const input = { amountSen, date: draft.date, accountId, note: draft.note }
    return editing ? updateRefund(db, draft.id, input) : createRefund(db, draft.id, expenseId, input)
  }, (amountSen) => {
    const balance = balancesAfter(ledger, draft.id, draft.date, pending(amountSen)).get(accountId)!
    return t('已记退款，{account}余额 {amount}', { account: accountById.get(accountId)!.name, amount: money(balance, accountById.get(accountId)!.currency) })
  })

  return (
    <AmountForm heading={heading} currency={accountById.get(accountId)!.currency} amountText={draft.amountText} busy={busy} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      <p>
        {t('{title}，{date}花了 {amount}', { title: describe(original, ledger).title, date: dayInText(original.date), amount: money(original.amountSen, original.currency) })}
        <small>{t('最多还能退 {amount}。退款会减少退款当月的「{title}」支出，不算收入。', { amount: money(left, original.currency), title: describe(original, ledger).title })}</small>
      </p>
      <AccountChips legend={t('退到哪个账户')} accounts={selectableAccounts(ledger, editing?.accountId).filter((a) => a.currency === original.currency)} value={accountId} onChange={setAccountId} />
      <p className="refund-target">
        {rich(original.accountId === null ? '钱会退到{account}'
          : accountId === original.accountId ? '钱会退到{account}（原来付款的账户）。退到别处的话，请在上面改选。'
            : '钱会退到{account}，原来是用{original}付的。', {
          account: <strong>{accountById.get(accountId)!.name}</strong>,
          original: original.accountId && accountById.get(original.accountId)!.name,
        })}
      </p>
      <Notices items={notices} />
      <DateNote draft={draft} change={change} min={original.date} />
    </AmountForm>
  )
}
