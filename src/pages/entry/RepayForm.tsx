import { useState, type ReactNode } from 'react'
import { rule } from '../../actions/core'
import { createRepay, updateRepay } from '../../actions/debts'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { CURRENCIES } from '../../domain/currency'
import { repaysOf, sumSettled } from '../../domain/debts'
import { parseAmount, plainAmount } from '../../domain/money'
import { useLedger } from '../../ui/LedgerContext'
import { dayInText, moneyError } from '../../ui/text'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, CounterField, DateNote, defaultAccountIn, Notices, selectableAccounts,
  type DraftState,
} from './fields'
import { useSave } from './useSave'
import { rich, t } from '../../i18n/t'

export function RepayForm({ debtId, heading, state, editing }: {
  debtId: string
  heading: ReactNode
  state: DraftState
  editing?: Transaction
}) {
  const ledger = useLedger()
  const { transactions, transactionById, accountById, personById, money } = ledger
  const { draft, change } = state
  const debt = transactionById.get(debtId)!
  const owedToMe = debt.type === 'lend'
  const person = personById.get(debt.personId!)!.name
  const [accountId, setAccountId] = useState(() => editing?.accountId ?? defaultAccountIn(ledger, debt.currency))
  const { busy, error, setError, save } = useSave(draft)
  const left = debt.amountSen - sumSettled(repaysOf(transactions, debtId).filter((t) => t.id !== draft.id))

  // 用别的货币还时，还了多少和抵掉多少要分开填。
  const { currency } = accountById.get(accountId)!
  const crossing = currency !== debt.currency
  const [settledText, setSettledText] = useState(() => (
    editing?.counterSen ? plainAmount(editing.counterSen) : crossing && !editing ? plainAmount(left) : ''))
  const settled = parseAmount(crossing ? settledText : draft.amountText)

  /** 换到别种货币的账户时，原来填的数字是欠款的货币，要移到「抵掉」那一栏。 */
  const chooseAccount = (id: string) => {
    const next = accountById.get(id)!.currency !== debt.currency
    if (next && !crossing) {
      setSettledText(draft.amountText)
      change({ amountText: '' })
    } else if (!next && crossing) {
      change({ amountText: settledText })
      setSettledText('')
    } else if (next && accountById.get(id)!.currency !== currency) change({ amountText: '' })
    setAccountId(id)
    setError(null)
  }

  const amount = parseAmount(draft.amountText)
  const pending = (amountSen: number) => [{ type: 'repay' as const, amountSen, accountId, originalTransactionId: debtId }]
  const notices = balanceNotices(ledger, draft.id, draft.date, [accountId], amount.ok ? pending(amount.sen) : null)

  const submit = () => save([accountId], async (amountSen) => {
    rule(settled.ok, settled.ok ? '' : t('抵掉多少欠款：{problem}', { problem: moneyError(settled.error) }))
    const input = { amountSen, settledSen: crossing ? settled.sen : null, date: draft.date, accountId, note: draft.note }
    return editing ? updateRepay(db, draft.id, input) : createRepay(db, draft.id, debtId, input)
  }, (amountSen) => {
    const balance = balancesAfter(ledger, draft.id, draft.date, pending(amountSen)).get(accountId)!
    const rest = left - (settled.ok ? settled.sen : 0)
    return [rest > 0 ? t('还剩 {amount}', { amount: money(rest, debt.currency) }) : t('已还清'), t('{account}余额 {amount}', { account: accountById.get(accountId)!.name, amount: money(balance, currency) })].join(t('，'))
  })

  return (
    <AmountForm heading={heading} currency={currency} amountText={draft.amountText} busy={busy} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      <p>
        {owedToMe ? t('{person}欠我', { person }) : t('我欠{person}', { person })} {money(debt.amountSen, debt.currency)}{t('，')}{dayInText(debt.date)}
        <small>{t('最多还能还 {amount}，可以分几次还。还款不算支出或收入。', { amount: money(left, debt.currency) })}</small>
      </p>
      <AccountChips legend={owedToMe ? t('钱进了哪个账户') : t('用哪个账户还')} accounts={selectableAccounts(ledger, editing?.accountId)}
        value={accountId} onChange={chooseAccount} />
      <p className="refund-target">
        {rich(owedToMe ? '{person}还的钱会进{account}' : '会从{account}付给{person}', { person, account: <strong>{accountById.get(accountId)!.name}</strong> })}
      </p>
      {crossing && (
        <>
          <CounterField label={t('抵掉多少欠款')} currency={debt.currency} value={settledText}
            onChange={(text) => { setSettledText(text); setError(null) }} />
          <p className="muted">{t(owedToMe
            ? '上面填收到多少{currency}，这里填当作还了多少{debtCurrency}。App 不算汇率，照你们说好的填。'
            : '上面填付出多少{currency}，这里填当作还了多少{debtCurrency}。App 不算汇率，照你们说好的填。', { currency: CURRENCIES[currency].name, debtCurrency: CURRENCIES[debt.currency].name })}</p>
        </>
      )}
      <Notices items={notices} />
      <DateNote draft={draft} change={change} min={debt.date} />
    </AmountForm>
  )
}
