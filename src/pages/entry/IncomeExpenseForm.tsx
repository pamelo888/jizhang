import { useMemo, useState, type ReactNode } from 'react'
import { baseAt, currentBudgets, periodAt } from '../../domain/budget'
import { CURRENCIES } from '../../domain/currency'
import { todayInMalaysia } from '../../domain/date'
import { rule } from '../../actions/core'
import { createEntry, createSplitEntry, updateEntry, type EntryInput } from '../../actions/transactions'
import { CurrencyChips } from '../../components/CurrencyChips'
import { PhotoPicker, type PhotoDraft } from '../../components/PhotoPicker'
import { Switch } from '../../components/Switch'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { formatMoney, parseAmount } from '../../domain/money'
import { mainBudgets, periodLabel, scopeName } from '../../ui/budget'
import { useLedger } from '../../ui/LedgerContext'
import { moneyError } from '../../ui/text'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, DateNote, defaultAccountId, Notices, selectableAccounts, type DraftState,
} from './fields'
import { PersonField } from './PersonField'
import { useSave } from './useSave'
import { t } from '../../i18n/t'

interface Share { key: string; name: string; amountText: string }
const newShare = (): Share => ({ key: crypto.randomUUID(), name: '', amountText: '' })

export function IncomeExpenseForm({ type, heading, state, editing }: {
  type: EntryInput['type']
  heading: ReactNode
  state: DraftState
  editing?: Transaction
}) {
  const ledger = useLedger()
  const { categories, categoryById, tripById, personById, transactions, accountById, mainCurrency, money, mainMoney } = ledger
  const { draft, change } = state
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const [accountId, setAccountId] = useState(() => editing?.accountId ?? defaultAccountId(ledger, type))
  const [byFriend, setByFriend] = useState(Boolean(editing?.personId))
  const [payerName, setPayerName] = useState(personById.get(editing?.personId ?? '')?.name ?? '')
  const [friendCurrency, setFriendCurrency] = useState(
    () => editing?.currency ?? accountById.get(accountId)!.currency)
  const [shares, setShares] = useState<Share[]>([])
  const [outing, setOuting] = useState(editing?.isOuting ?? false)
  const [tripName, setTripName] = useState((editing?.tripId && tripById.get(editing.tripId)?.name) || '')
  const [photos, setPhotos] = useState<PhotoDraft>(() => ({ ids: editing?.photoIds ?? [], added: [] }))
  const [preparing, setPreparing] = useState(false)
  const { busy, error, setError, save } = useSave(draft)

  const currency = byFriend ? friendCurrency : accountById.get(accountId)!.currency
  const isPlay = categoryById.get(categoryId)?.systemKey === 'play'
  const isOuting = type === 'expense' && (isPlay || outing)
  const shownCategories = categories.filter(
    (c) => c.kind === type && (c.archivedAt === null || c.id === editing?.categoryId))

  const recentTrips = useMemo(() => {
    const lastUsed = new Map<string, number>()
    for (const t of transactions) {
      if (t.tripId) lastUsed.set(t.tripId, Math.max(lastUsed.get(t.tripId) ?? 0, t.createdAt))
    }
    return [...lastUsed].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([tripId]) => tripById.get(tripId)!.name)
  }, [transactions, tripById])

  /** 这笔算进哪个预算。两个都没设时不显示，免得干扰。 */
  const budgetHint = () => {
    if (type !== 'expense' || categoryId === '') return null
    const { budgets, budgetCycles } = mainBudgets(ledger)
    const periodOf = (scope: 'eat' | 'play') => {
      const period = periodAt(budgetCycles, scope, draft.date)
      return period && baseAt(budgets, scope, period.start) !== null ? period : null
    }
    if (!periodOf('eat') && !periodOf('play')) return null
    if (currency !== mainCurrency) return t('预算只算{main}，这笔{currency}不占预算。', { main: CURRENCIES[mainCurrency].name, currency: CURRENCIES[currency].name })
    const scope = isOuting ? 'play' : categoryById.get(categoryId)?.systemKey === 'eat' ? 'eat' : null
    const period = scope && periodOf(scope)
    if (!period) return t('这笔不占预算。')
    const name = scopeName(ledger, scope)
    const today = todayInMalaysia()
    if (today < period.start || today > period.end) return t('算进「{name}」{period}那一期的预算。', { name, period: periodLabel(period) })
    const left = currentBudgets(ledger, today)[scope]?.leftSen ?? 0
    return left > 0 ? t('算进「{name}」的预算，记这笔之前还剩 {amount}。', { name, amount: mainMoney(left) })
      : t('算进「{name}」的预算，记这笔之前已经用完。', { name })
  }

  const chooseCategory = (next: string) => {
    // 从「玩」改成别的分类时，「出去玩」回到关闭。
    if (isPlay && next !== categoryId) setOuting(false)
    setCategoryId(next)
    setError(null)
  }

  const amount = parseAmount(draft.amountText)
  const pending = (amountSen: number) => [{ type, amountSen, accountId }]
  const accountIds = byFriend ? [] : [accountId]
  const notices = balanceNotices(ledger, draft.id, draft.date, accountIds, amount.ok ? pending(amount.sen) : null)

  const splitting = !byFriend && shares.length > 0
  const parsedShares = shares.map((share) => parseAmount(share.amountText))
  const theirsSen = parsedShares.reduce((sum, share) => sum + (share.ok ? share.sen : 0), 0)
  const changeShare = (key: string, changes: Partial<Share>) => {
    setShares((old) => old.map((share) => (share.key === key ? { ...share, ...changes } : share)))
    setError(null)
  }

  const submit = () => save(accountIds, async (amountSen) => {
    if (byFriend) rule(payerName.trim() !== '', t('请填写是哪位朋友帮你付的'))
    const input: EntryInput = {
      type, amountSen, date: draft.date, accountId, categoryId, isOuting, tripName: isOuting ? tripName : '', note: draft.note,
      photoIds: photos.ids, newPhotos: photos.added,
      payerName: byFriend ? payerName : '', currency,
    }
    if (splitting) {
      const people = shares.map((share, index) => {
        const parsed = parsedShares[index]!
        rule(parsed.ok, parsed.ok ? '' : t('{name}的份：{problem}', { name: share.name.trim() || t('朋友@one'), problem: moneyError(parsed.error) }))
        return { personName: share.name, amountSen: parsed.sen }
      })
      return createSplitEntry(db, draft.id, input, people)
    }
    return (editing ? updateEntry : createEntry)(db, draft.id, input)
  }, (amountSen) => {
    if (byFriend) return t('已保存，这笔是{person}帮你付的', { person: payerName.trim() })
    const balance = balancesAfter(ledger, draft.id, draft.date, pending(amountSen)).get(accountId)!
    return t('已保存，{account}余额 {amount}', { account: accountById.get(accountId)!.name, amount: money(balance, currency) })
      + (splitting ? t('，朋友欠你 {amount}', { amount: money(theirsSen, currency) }) : '')
  })

  return (
    <AmountForm heading={heading} currency={currency} amountText={draft.amountText} busy={busy || preparing} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      <fieldset>
        <legend>{t('分类@one')}</legend>
        <div className="category-grid">
          {shownCategories.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === categoryId} onClick={() => chooseCategory(c.id)}>
              <span className="emoji" aria-hidden="true">{c.icon}</span>{c.name}
            </button>
          ))}
        </div>
      </fieldset>

      <AccountChips legend={t('账户@one')} accounts={selectableAccounts(ledger, editing?.accountId)} value={byFriend ? '' : accountId}
        onChange={(id) => { setAccountId(id); setByFriend(false); setError(null) }}
        extra={type === 'expense' && (
          <button type="button" aria-pressed={byFriend} onClick={() => { setFriendCurrency(currency); setByFriend(true); setError(null) }}>{t('朋友帮我付')}</button>
        )} />
      {byFriend && (
        <>
          <PersonField label={t('谁帮我付')} value={payerName} onChange={(name) => { setPayerName(name); setError(null) }} />
          <CurrencyChips legend={t('朋友付的是哪种钱')} value={friendCurrency} onChange={(next) => { setFriendCurrency(next); setError(null) }} />
          <p className="muted">{t('只填你自己的份。这笔算你的支出，账户余额不变，并记下你欠朋友多少。')}</p>
        </>
      )}
      <Notices items={notices} />

      {type === 'expense' && !editing && !byFriend && (
        <>
          <Switch label={t('有朋友的份')} checked={splitting} onChange={(on) => { setShares(on ? [newShare()] : []); setError(null) }}
            hint={splitting ? t('上面填整张账单的金额') : undefined} />
          {shares.map((share, index) => (
            <div key={share.key} className="share">
              <PersonField label={t('第 {number} 位朋友', { number: index + 1 })} value={share.name} onChange={(name) => changeShare(share.key, { name })} />
              <div className="share-amount">
                <label className="field">{t('朋友的份（{symbol}）', { symbol: CURRENCIES[currency].symbol })}
                  <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={share.amountText}
                    onChange={(event) => changeShare(share.key, { amountText: event.target.value })} />
                </label>
                {shares.length > 1 && (
                  <button type="button" onClick={() => setShares(shares.filter((s) => s.key !== share.key))}>{t('移除')}</button>
                )}
              </div>
            </div>
          ))}
          {splitting && (
            <>
              <button type="button" onClick={() => setShares([...shares, newShare()])}>{t('再加一位朋友')}</button>
              {amount.ok && theirsSen > 0 && theirsSen < amount.sen && (
                <p className="hint-box" role="note">
                  {t('你的份 {mine} 算支出，朋友欠你 {theirs}，{account}一共少 {total}。', { mine: formatMoney(amount.sen - theirsSen, currency), theirs: formatMoney(theirsSen, currency), account: accountById.get(accountId)!.name, total: formatMoney(amount.sen, currency) })}
                </p>
              )}
            </>
          )}
        </>
      )}

      {type === 'expense' && (
        <>
          <Switch label={t('出去玩')} checked={isOuting} disabled={isPlay} onChange={setOuting}
            hint={isPlay ? t('「{name}」分类会自动打开', { name: scopeName(ledger, 'play') }) : isOuting && currency === mainCurrency ? t('算进{name}的预算', { name: scopeName(ledger, 'play') }) : undefined} />
          {isOuting && (
            <div className="trip">
              <input aria-label={t('出行名称')} placeholder={t('出行名称（选填），例如 槟城旅行')} maxLength={20}
                value={tripName} onChange={(event) => setTripName(event.target.value)} />
              {recentTrips.length > 0 && (
                <div className="chips" aria-label={t('最近的出行')}>
                  {recentTrips.map((name) => (
                    <button key={name} type="button" aria-pressed={name === tripName}
                      onClick={() => setTripName(name === tripName ? '' : name)}>{name}</button>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
      {!editing && budgetHint() && <p className="muted">{budgetHint()}</p>}
      {type === 'expense' && <PhotoPicker photos={photos} onChange={setPhotos} onBusy={setPreparing} />}
      <DateNote draft={draft} change={change} />
    </AmountForm>
  )
}
