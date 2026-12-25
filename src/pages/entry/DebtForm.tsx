import { useState, type ReactNode } from 'react'
import { createDebt, updateDebt, type DebtInput } from '../../actions/debts'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { parseAmount } from '../../domain/money'
import { useLedger } from '../../ui/LedgerContext'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, DateNote, defaultAccountId, Notices, selectableAccounts, type DraftState,
} from './fields'
import { PersonField } from './PersonField'
import { useSave } from './useSave'
import { t, type TextKey } from '../../i18n/t'

const KINDS = {
  lend: { label: '朋友欠我', hint: '例如帮朋友先付了钱，或转了钱给朋友，还没收回来。', account: '钱从哪个账户出去' },
  borrow: { label: '我欠朋友', hint: '例如朋友给了我现金，我还没转回去。', account: '钱进了哪个账户' },
} as const satisfies Record<string, Record<string, TextKey>>

export function DebtForm({ heading, state, editing }: { heading: ReactNode; state: DraftState; editing?: Transaction }) {
  const ledger = useLedger()
  const { personById, accountById, money } = ledger
  const { draft, change } = state
  const [type, setType] = useState<DebtInput['type']>(editing?.type === 'borrow' ? 'borrow' : 'lend')
  const [personName, setPersonName] = useState(personById.get(editing?.personId ?? '')?.name ?? '')
  const [accountId, setAccountId] = useState(() => editing?.accountId ?? defaultAccountId(ledger))
  const { busy, error, setError, save } = useSave(draft)

  const amount = parseAmount(draft.amountText)
  const pending = (amountSen: number) => [{ type, amountSen, accountId }]
  const notices = balanceNotices(ledger, draft.id, draft.date, [accountId], amount.ok ? pending(amount.sen) : null)

  const submit = () => save([accountId], (amountSen) => {
    const input = { type, personName, amountSen, date: draft.date, accountId, note: draft.note }
    return (editing ? updateDebt : createDebt)(db, draft.id, input)
  }, (amountSen) => {
    const balance = balancesAfter(ledger, draft.id, draft.date, pending(amountSen)).get(accountId)!
    return t('已保存，{account}余额 {amount}', { account: accountById.get(accountId)!.name, amount: money(balance, accountById.get(accountId)!.currency) })
  })

  return (
    <AmountForm heading={heading} currency={accountById.get(accountId)!.currency} amountText={draft.amountText} busy={busy} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      <fieldset>
        <legend>{t('谁欠谁')}</legend>
        {/* 记好后不能换方向，选错了就删除重记。 */}
        {!editing && (
          <div className="chips">
            {(['lend', 'borrow'] as const).map((kind) => (
              <button key={kind} type="button" aria-pressed={kind === type} onClick={() => setType(kind)}>{t(KINDS[kind].label)}</button>
            ))}
          </div>
        )}
        <small>{t(editing ? KINDS[type].label : KINDS[type].hint)}</small>
      </fieldset>
      <PersonField label={t('朋友的名字')} value={personName} onChange={(name) => { setPersonName(name); setError(null) }} />
      <AccountChips legend={t(KINDS[type].account)} accounts={selectableAccounts(ledger, editing?.accountId)}
        value={accountId} onChange={setAccountId} />
      <Notices items={notices} />
      <p className="muted">{t('欠款和还款都不算支出或收入。')}</p>
      <DateNote draft={draft} change={change} />
    </AmountForm>
  )
}
