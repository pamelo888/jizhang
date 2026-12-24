import { useMemo, useState, type ReactNode } from 'react'
import { createEntry, updateEntry, type EntryInput } from '../../actions/transactions'
import { PhotoPicker, type PhotoDraft } from '../../components/PhotoPicker'
import { Switch } from '../../components/Switch'
import { db } from '../../db/db'
import type { Transaction } from '../../db/types'
import { parseAmount } from '../../domain/money'
import { useLedger } from '../../ui/LedgerContext'
import { AmountForm } from './AmountForm'
import {
  AccountChips, balanceNotices, balancesAfter, DateNote, defaultAccountId, Notices, selectableAccounts, type DraftState,
} from './fields'
import { useSave } from './useSave'

export function IncomeExpenseForm({ type, heading, state, editing }: {
  type: EntryInput['type']
  heading: ReactNode
  state: DraftState
  editing?: Transaction
}) {
  const ledger = useLedger()
  const { categories, categoryById, tripById, transactions, accountById, rm } = ledger
  const { draft, change } = state
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const [accountId, setAccountId] = useState(() => editing?.accountId ?? defaultAccountId(ledger, type))
  const [outing, setOuting] = useState(editing?.isOuting ?? false)
  const [tripName, setTripName] = useState((editing?.tripId && tripById.get(editing.tripId)?.name) || '')
  const [photos, setPhotos] = useState<PhotoDraft>(() => ({ ids: editing?.photoIds ?? [], added: [] }))
  const [preparing, setPreparing] = useState(false)
  const { busy, error, setError, save } = useSave(draft)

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

  const chooseCategory = (next: string) => {
    // 从「玩」改成别的分类时，「出去玩」回到关闭。
    if (isPlay && next !== categoryId) setOuting(false)
    setCategoryId(next)
    setError(null)
  }

  const amount = parseAmount(draft.amountText)
  const pending = (amountSen: number) => [{ type, amountSen, accountId }]
  const notices = balanceNotices(ledger, draft.id, draft.date, [accountId], amount.ok ? pending(amount.sen) : null)

  const submit = () => save([accountId], (amountSen) => {
    const input: EntryInput = {
      type, amountSen, date: draft.date, accountId, categoryId, isOuting, tripName: isOuting ? tripName : '', note: draft.note,
      photoIds: photos.ids, newPhotos: photos.added,
    }
    return (editing ? updateEntry : createEntry)(db, draft.id, input)
  }, (amountSen) => {
    const balance = balancesAfter(ledger, draft.id, draft.date, pending(amountSen)).get(accountId)!
    return `已保存，${accountById.get(accountId)!.name}余额 ${rm(balance)}`
  })

  return (
    <AmountForm heading={heading} amountText={draft.amountText} busy={busy || preparing} error={error} onSubmit={submit}
      onAmount={(amountText) => { change({ amountText }); setError(null) }}>
      <fieldset>
        <legend>分类</legend>
        <div className="category-grid">
          {shownCategories.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === categoryId} onClick={() => chooseCategory(c.id)}>
              <span className="emoji" aria-hidden="true">{c.icon}</span>{c.name}
            </button>
          ))}
        </div>
      </fieldset>

      <AccountChips legend="账户" accounts={selectableAccounts(ledger, editing?.accountId)} value={accountId} onChange={setAccountId} />
      <Notices items={notices} />

      {type === 'expense' && (
        <>
          <Switch label="出去玩" checked={isOuting} disabled={isPlay} onChange={setOuting}
            hint={isPlay ? '「玩」分类会自动打开' : isOuting ? '算进玩的预算' : undefined} />
          {isOuting && (
            <div className="trip">
              <input aria-label="出行名称" placeholder="出行名称（选填），例如 槟城旅行" maxLength={20}
                value={tripName} onChange={(event) => setTripName(event.target.value)} />
              {recentTrips.length > 0 && (
                <div className="chips" aria-label="最近的出行">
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
      {type === 'expense' && <PhotoPicker photos={photos} onChange={setPhotos} onBusy={setPreparing} />}
      <DateNote draft={draft} change={change} />
    </AmountForm>
  )
}
