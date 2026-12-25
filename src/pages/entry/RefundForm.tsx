import { useState, type ReactNode } from 'react'
import { createRefund, updateRefund } from '../../actions/refunds'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { refundsOf, sumSen } from '../../domain/ledger'
import { parseAmount } from '../../domain/money'
import { describe } from '../../ui/describe'
import { useLedger } from '../../ui/LedgerContext'
import { dayLabel } from '../../ui/text'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, DateNote, defaultAccountIn, Notices, selectableAccounts, type DraftState,
} from './fields'
import { useSave } from './useSave'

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
    return `已记退款，${accountById.get(accountId)!.name}余额 ${money(balance, accountById.get(accountId)!.currency)}`
  })

  return (
    <AmountForm heading={heading} currency={accountById.get(accountId)!.currency} amountText={draft.amountText} busy={busy} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      <p>
        {describe(original, ledger).title}，{dayLabel(original.date)}花了 {money(original.amountSen, original.currency)}
        <small>最多还能退 {money(left, original.currency)}。退款会减少退款当月的「{describe(original, ledger).title}」支出，不算收入。</small>
      </p>
      <AccountChips legend="退到哪个账户" accounts={selectableAccounts(ledger, editing?.accountId).filter((a) => a.currency === original.currency)} value={accountId} onChange={setAccountId} />
      <p className="refund-target">
        钱会退到<strong>{accountById.get(accountId)!.name}</strong>
        {original.accountId !== null && (accountId === original.accountId
          ? '（原来付款的账户）。退到别处的话，请在上面改选。'
          : `，原来是用${accountById.get(original.accountId)!.name}付的。`)}
      </p>
      <Notices items={notices} />
      <DateNote draft={draft} change={change} min={original.date} />
    </AmountForm>
  )
}
