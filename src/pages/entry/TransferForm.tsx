import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { rule } from '../../actions/core'
import { createTransfer, updateTransfer } from '../../actions/transfers'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { CURRENCIES } from '../../domain/currency'
import { formatMoney, parseAmount } from '../../domain/money'
import { useLedger } from '../../ui/LedgerContext'
import { MONEY_ERRORS } from '../../ui/text'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, CounterField, DateNote, defaultAccountId, Notices, plainAmount, selectableAccounts,
  type DraftState,
} from './fields'
import { useSave } from './useSave'

/** 手续费选填，空白和 0 都表示没有。 */
function parseFee(text: string) {
  return /^0*(\.0{0,2})?$/.test(text.trim()) ? { ok: true as const, sen: 0 } : parseAmount(text)
}

export function TransferForm({ heading, state, editing }: { heading: ReactNode; state: DraftState; editing?: Transaction }) {
  const ledger = useLedger()
  const { transactions, accountById, money } = ledger
  const { draft, change } = state
  const [fromId, setFromId] = useState(() => editing?.accountId ?? defaultAccountId(ledger))
  const [toId, setToId] = useState(editing?.toAccountId ?? '')
  const [feeText, setFeeText] = useState(() => {
    const fee = editing && transactions.find((t) => t.parentTransferId === editing.id)
    return fee ? plainAmount(fee.amountSen) : ''
  })
  const [receivedText, setReceivedText] = useState(editing?.counterSen ? plainAmount(editing.counterSen) : '')
  const { busy, error, setError, save } = useSave(draft)
  const accounts = selectableAccounts(ledger, editing?.accountId, editing?.toAccountId)

  const amount = parseAmount(draft.amountText)
  const fee = parseFee(feeText)
  // 换钱：两边货币不同，收到多少要另外填。
  const from = accountById.get(fromId)!
  const to = accountById.get(toId)
  const crossing = to !== undefined && to.currency !== from.currency
  const received = parseAmount(receivedText)
  const counterSen = crossing && received.ok ? received.sen : null
  const pending = (amountSen: number, feeSen: number) => [
    { type: 'transfer' as const, amountSen, counterSen, accountId: fromId, toAccountId: toId },
    { type: 'expense' as const, amountSen: feeSen, accountId: fromId },
  ]
  const ready = amount.ok && fee.ok && to !== undefined && (!crossing || received.ok)
  const notices = balanceNotices(ledger, draft.id, draft.date, toId ? [fromId, toId] : [fromId],
    ready ? pending(amount.sen, fee.sen) : null)

  const submit = () => save([fromId, toId], async (amountSen) => {
    rule(fee.ok, fee.ok ? '' : `手续费：${MONEY_ERRORS[fee.error]}`)
    if (crossing) rule(received.ok, received.ok ? '' : `收到多少${CURRENCIES[to.currency].name}：${MONEY_ERRORS[received.error]}`)
    await (editing ? updateTransfer : createTransfer)(db, draft.id, {
      amountSen, toAmountSen: counterSen, feeSen: fee.sen, date: draft.date, accountId: fromId, toAccountId: toId, note: draft.note,
    })
  }, (amountSen) => {
    const after = balancesAfter(ledger, draft.id, draft.date, pending(amountSen, fee.ok ? fee.sen : 0))
    return `已转账，${[fromId, toId].map((id) => `${accountById.get(id)!.name} ${money(after.get(id)!, accountById.get(id)!.currency)}`).join('，')}`
  })

  return (
    <AmountForm heading={heading} currency={from.currency} amountText={draft.amountText} busy={busy} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      {accounts.length < 2 ? (
        <p className="hint-box">转账需要两个账户，<Link to="/accounts/new">先添加一个</Link>。</p>
      ) : (
        <>
          <AccountChips legend="从哪里转出" accounts={accounts} value={fromId}
            onChange={(id) => { setFromId(id); if (id === toId) setToId(''); setError(null) }} />
          <AccountChips legend="转到哪里" accounts={accounts.filter((a) => a.id !== fromId)} value={toId}
            onChange={(id) => { setToId(id); setError(null) }} />
          {crossing && (
            <>
              <CounterField label={`${to.name}收到多少`} currency={to.currency} value={receivedText}
                onChange={(text) => { setReceivedText(text); setError(null) }} />
              <p className="muted">照实际拿到的填，App 不算汇率。换钱不算支出或收入。</p>
            </>
          )}
        </>
      )}
      <label className="field">手续费（选填{from.currency !== ledger.mainCurrency && `，${CURRENCIES[from.currency].symbol}`}）
        <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={feeText}
          onChange={(event) => { setFeeText(event.target.value); setError(null) }} />
      </label>
      {amount.ok && fee.ok && fee.sen > 0 && (
        <p className="muted">{accountById.get(fromId)!.name}一共少 {formatMoney(amount.sen + fee.sen, from.currency)}，手续费算进支出。</p>
      )}
      <Notices items={notices} />
      <DateNote draft={draft} change={change} />
    </AmountForm>
  )
}
