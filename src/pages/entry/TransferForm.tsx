import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { rule } from '../../actions/core'
import { createTransfer, updateTransfer } from '../../actions/transfers'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { formatRM, parseAmount } from '../../domain/money'
import { useLedger } from '../../ui/LedgerContext'
import { MONEY_ERRORS } from '../../ui/text'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, DateNote, defaultAccountId, Notices, plainAmount, selectableAccounts,
  type DraftState,
} from './fields'
import { useSave } from './useSave'

/** 手续费选填，空白和 0 都表示没有。 */
function parseFee(text: string) {
  return /^0*(\.0{0,2})?$/.test(text.trim()) ? { ok: true as const, sen: 0 } : parseAmount(text)
}

export function TransferForm({ heading, state, editing }: { heading: ReactNode; state: DraftState; editing?: Transaction }) {
  const ledger = useLedger()
  const { transactions, accountById, rm } = ledger
  const { draft, change } = state
  const [fromId, setFromId] = useState(() => editing?.accountId ?? defaultAccountId(ledger))
  const [toId, setToId] = useState(editing?.toAccountId ?? '')
  const [feeText, setFeeText] = useState(() => {
    const fee = editing && transactions.find((t) => t.parentTransferId === editing.id)
    return fee ? plainAmount(fee.amountSen) : ''
  })
  const { busy, error, setError, save } = useSave(draft)
  const accounts = selectableAccounts(ledger, editing?.accountId, editing?.toAccountId)

  const amount = parseAmount(draft.amountText)
  const fee = parseFee(feeText)
  const pending = (amountSen: number, feeSen: number) => [
    { type: 'transfer' as const, amountSen, accountId: fromId, toAccountId: toId },
    { type: 'expense' as const, amountSen: feeSen, accountId: fromId },
  ]
  const ready = amount.ok && fee.ok && toId !== ''
  const notices = balanceNotices(ledger, draft.id, draft.date, toId ? [fromId, toId] : [fromId],
    ready ? pending(amount.sen, fee.sen) : null)

  const submit = () => save([fromId, toId], async (amountSen) => {
    rule(fee.ok, fee.ok ? '' : `手续费：${MONEY_ERRORS[fee.error]}`)
    await (editing ? updateTransfer : createTransfer)(db, draft.id, {
      amountSen, feeSen: fee.sen, date: draft.date, accountId: fromId, toAccountId: toId, note: draft.note,
    })
  }, (amountSen) => {
    const after = balancesAfter(ledger, draft.id, draft.date, pending(amountSen, fee.ok ? fee.sen : 0))
    return `已转账，${[fromId, toId].map((id) => `${accountById.get(id)!.name} ${rm(after.get(id)!)}`).join('，')}`
  })

  return (
    <AmountForm heading={heading} amountText={draft.amountText} busy={busy} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      {accounts.length < 2 ? (
        <p className="hint-box">转账需要两个账户，<Link to="/accounts/new">先添加一个</Link>。</p>
      ) : (
        <>
          <AccountChips legend="从哪里转出" accounts={accounts} value={fromId}
            onChange={(id) => { setFromId(id); if (id === toId) setToId(''); setError(null) }} />
          <AccountChips legend="转到哪里" accounts={accounts.filter((a) => a.id !== fromId)} value={toId}
            onChange={(id) => { setToId(id); setError(null) }} />
        </>
      )}
      <label className="field">手续费（选填）
        <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={feeText}
          onChange={(event) => { setFeeText(event.target.value); setError(null) }} />
      </label>
      {amount.ok && fee.ok && fee.sen > 0 && (
        <p className="muted">{accountById.get(fromId)!.name}一共少 {formatRM(amount.sen + fee.sen)}，手续费算进支出。</p>
      )}
      <Notices items={notices} />
      <DateNote draft={draft} change={change} />
    </AmountForm>
  )
}
