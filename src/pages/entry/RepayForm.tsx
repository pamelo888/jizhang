import { useState, type ReactNode } from 'react'
import { createRepay, updateRepay } from '../../actions/debts'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { repaysOf } from '../../domain/debts'
import { sumSen } from '../../domain/ledger'
import { parseAmount } from '../../domain/money'
import { useLedger } from '../../ui/LedgerContext'
import { dayLabel } from '../../ui/text'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, DateNote, defaultAccountId, Notices, selectableAccounts, type DraftState,
} from './fields'
import { useSave } from './useSave'

export function RepayForm({ debtId, heading, state, editing }: {
  debtId: string
  heading: ReactNode
  state: DraftState
  editing?: Transaction
}) {
  const ledger = useLedger()
  const { transactions, transactionById, accountById, personById, rm } = ledger
  const { draft, change } = state
  const debt = transactionById.get(debtId)!
  const owedToMe = debt.type === 'lend'
  const person = personById.get(debt.personId!)!.name
  const [accountId, setAccountId] = useState(() => editing?.accountId ?? defaultAccountId(ledger))
  const { busy, error, setError, save } = useSave(draft)
  const left = debt.amountSen - sumSen(repaysOf(transactions, debtId).filter((t) => t.id !== draft.id))

  const amount = parseAmount(draft.amountText)
  const pending = (amountSen: number) => [{ type: 'repay' as const, amountSen, accountId, originalTransactionId: debtId }]
  const notices = balanceNotices(ledger, draft.id, draft.date, [accountId], amount.ok ? pending(amount.sen) : null)

  const submit = () => save([accountId], (amountSen) => {
    const input = { amountSen, date: draft.date, accountId, note: draft.note }
    return editing ? updateRepay(db, draft.id, input) : createRepay(db, draft.id, debtId, input)
  }, (amountSen) => {
    const balance = balancesAfter(ledger, draft.id, draft.date, pending(amountSen)).get(accountId)!
    const rest = left - amountSen
    return `${rest > 0 ? `还剩 ${rm(rest)}` : '已还清'}，${accountById.get(accountId)!.name}余额 ${rm(balance)}`
  })

  return (
    <AmountForm heading={heading} amountText={draft.amountText} busy={busy} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      <p>
        {owedToMe ? `${person}欠我` : `我欠${person}`} {rm(debt.amountSen)}，{dayLabel(debt.date)}
        <small>最多还能还 {rm(left)}，可以分几次还。还款不算支出或收入。</small>
      </p>
      <AccountChips legend={owedToMe ? '钱进了哪个账户' : '用哪个账户还'} accounts={selectableAccounts(ledger, editing?.accountId)}
        value={accountId} onChange={setAccountId} />
      <p className="refund-target">
        {owedToMe ? `${person}还的钱会进` : `会从`}<strong>{accountById.get(accountId)!.name}</strong>{!owedToMe && `付给${person}`}
      </p>
      <Notices items={notices} />
      <DateNote draft={draft} change={change} min={debt.date} />
    </AmountForm>
  )
}
