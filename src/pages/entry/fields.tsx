import { useState, type ReactNode } from 'react'
import type { Account, Transaction } from '../../db/types'
import { CURRENCIES, type Currency } from '../../domain/currency'
import { isValidDate, todayInMalaysia } from '../../domain/date'
import { accountBalances, lastAdjustmentDate } from '../../domain/ledger'
import { formatSen } from '../../domain/money'
import { AccountMark } from '../../themes/art'
import { useLedger, type Ledger } from '../../ui/LedgerContext'
import { dayInText } from '../../ui/text'
import { t } from '../../i18n/t'

/** 各种表单共有的内容。切换支出、收入、转账时保留。 */
export interface Draft {
  /** 打开表单时生成，防止重复保存。 */
  id: string
  amountText: string
  /** 只在打开时取今天，跨过午夜也不会悄悄改变。 */
  date: string
  note: string
}

export function useDraft(editing?: Transaction, amountSen?: number) {
  const [draft, setDraft] = useState<Draft>(() => {
    const sen = editing?.amountSen ?? amountSen
    return {
      id: editing?.id ?? crypto.randomUUID(),
      amountText: sen === undefined ? '' : plainAmount(sen),
      date: editing?.date ?? todayInMalaysia(),
      note: editing?.note ?? '',
    }
  })
  return { draft, change: (changes: Partial<Draft>) => setDraft((old) => ({ ...old, ...changes })) }
}

export type DraftState = ReturnType<typeof useDraft>

export const plainAmount = (sen: number) => formatSen(sen).replaceAll(',', '')

export function AccountChips({ legend, accounts, value, onChange, extra }: {
  legend: string
  accounts: Account[]
  value: string
  onChange: (id: string) => void
  extra?: ReactNode
}) {
  const { mainCurrency } = useLedger()
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="chips">
        {accounts.map((a) => (
          <button key={a.id} type="button" aria-pressed={a.id === value} style={{ '--tint': a.color }} onClick={() => onChange(a.id)}>
            <AccountMark account={a} />{a.name}
            {a.currency !== mainCurrency && <small className="chip-unit">{CURRENCIES[a.currency].symbol}</small>}
          </button>
        ))}
        {extra}
      </div>
    </fieldset>
  )
}

export function DateNote({ draft, change, min }: DraftState & { min?: string }) {
  return (
    <div className="date-note">
      <label className="field">{t('日期')}
        <input type="date" value={draft.date} min={min} max={todayInMalaysia()}
          onChange={(event) => change({ date: event.target.value })} />
      </label>
      <label className="field">{t('备注')}
        <input value={draft.note} maxLength={200} placeholder={t('选填')}
          onChange={(event) => change({ note: event.target.value })} />
      </label>
    </div>
  )
}

/** 使用中的账户，再加上正在修改的记录原本的账户。 */
export const selectableAccounts = (ledger: Ledger, ...keep: (string | null | undefined)[]) =>
  ledger.accounts.filter((a) => a.archivedAt === null || keep.includes(a.id))

export function defaultAccountId({ activeAccounts, settings }: Ledger, type: 'expense' | 'income' = 'expense'): string {
  const last = type === 'expense' ? settings.lastExpenseAccountId : settings.lastIncomeAccountId
  return activeAccounts.some((a) => a.id === last) ? last! : activeAccounts[0]!.id
}

/** 默认用同一种货币的账户；没有的话才用别的。 */
export function defaultAccountIn(ledger: Ledger, currency: Currency): string {
  const preferred = defaultAccountId(ledger)
  if (ledger.accountById.get(preferred)!.currency === currency) return preferred
  return ledger.activeAccounts.find((a) => a.currency === currency)?.id ?? preferred
}

/** 两边货币不同时，另外填的那个数字。 */
export function CounterField({ label, currency, value, onChange }: {
  label: string
  currency: Currency
  value: string
  onChange: (text: string) => void
}) {
  return (
    <label className="field">{label}{t('（{symbol}）', { symbol: CURRENCIES[currency].symbol })}
      <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

type Pending = Pick<Transaction, 'type' | 'amountSen' | 'accountId'> & Partial<Transaction>

/** 假设保存后各账户的余额。`pending` 会取代正在修改的那笔（和它的手续费）。 */
export function balancesAfter(ledger: Ledger, id: string, date: string, pending: Pending[]): Map<string, number> {
  const kept = ledger.transactions.filter((t) => t.id !== id && t.parentTransferId !== id)
  const drafts = pending.map((p) => (
    { toAccountId: null, originalTransactionId: null, counterSen: null, ...p, id: `draft-${p.type}`, date, deletedAt: null }) as Transaction)
  return accountBalances(ledger.accounts, [...kept, ...drafts])
}

/** 保存前的提醒，都不会阻止保存。`pending` 为空表示金额还没填好。 */
export function balanceNotices(ledger: Ledger, id: string, date: string, accountIds: string[], pending: Pending[] | null): string[] {
  if (!isValidDate(date)) return []
  const after = pending && balancesAfter(ledger, id, date, pending)
  const others = ledger.transactions.filter((t) => t.id !== id)
  const notices: string[] = []
  for (const accountId of new Set(accountIds)) {
    const account = ledger.accountById.get(accountId)
    if (!account) continue
    if (date < account.openingDate) {
      notices.push(t('「{account}」从{date}开始记。这笔更早，所以它的余额不变，支出和收入仍会进统计。', { account: account.name, date: dayInText(account.openingDate) }))
      continue
    }
    if (!after) continue
    const balance = after.get(accountId)!
    if (balance === ledger.balances.get(accountId)) continue
    const adjusted = lastAdjustmentDate(others, accountId)
    if (adjusted !== null && date <= adjusted) {
      notices.push(t('「{account}」在{date}对过账。如果这笔发生在对账之前，当时可能已经算进去了。保存后余额会变成 {amount}，不对的话请再对一次账。', { account: account.name, date: dayInText(adjusted), amount: ledger.money(balance, account.currency) }))
    }
    if (balance < 0 && balance < ledger.balances.get(accountId)!) {
      notices.push(t('余额不够，保存后「{account}」会变成 {amount}。仍然可以保存。', { account: account.name, amount: ledger.money(balance, account.currency) }))
    }
  }
  return notices
}

/** 保存后是否要给「重新对账」的入口。 */
export function accountToRecheck(ledger: Ledger, id: string, date: string, accountIds: string[]): string | undefined {
  const others = ledger.transactions.filter((t) => t.id !== id)
  return accountIds.find((accountId) => {
    const adjusted = lastAdjustmentDate(others, accountId)
    const opening = ledger.accountById.get(accountId)?.openingDate ?? ''
    return adjusted !== null && date <= adjusted && date >= opening
  })
}

export function Notices({ items }: { items: string[] }) {
  return items.map((text) => <p key={text} className="hint-box" role="note">{text}</p>)
}
