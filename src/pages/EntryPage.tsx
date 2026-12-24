import { useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { rule } from '../actions/core'
import { createEntry, updateEntry, type EntryInput } from '../actions/transactions'
import { Icon } from '../components/Icon'
import { Keypad } from '../components/Keypad'
import { FormError, Page } from '../components/Page'
import { Switch } from '../components/Switch'
import { db } from '../db/db'
import type { Transaction } from '../db/types'
import { isValidDate, todayInMalaysia } from '../domain/date'
import { pressKey } from '../domain/keypad'
import { accountBalances } from '../domain/ledger'
import { formatRM, formatSen, parseAmount } from '../domain/money'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { dayLabel, MONEY_ERRORS } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'

export function EntryPage() {
  const { id } = useParams()
  const { transactions } = useLedger()
  const editing = id ? transactions.find((t) => t.id === id) : undefined
  if (id && !editing) return <Page title="修改" back="/records"><p className="empty">这笔记录已经不在了。</p></Page>
  return <EntryForm editing={editing} />
}

type EntryType = EntryInput['type']

function EntryForm({ editing }: { editing: Transaction | undefined }) {
  const ledger = useLedger()
  const { activeAccounts, accounts, accountById, categories, categoryById, tripById, transactions, settings, rm } = ledger

  const defaultAccount = (type: EntryType) => {
    const last = type === 'expense' ? settings.lastExpenseAccountId : settings.lastIncomeAccountId
    return activeAccounts.some((a) => a.id === last) ? last! : activeAccounts[0]!.id
  }

  // 这些都只在打开表单时取一次：id 防止重复保存；日期跨过午夜也不会悄悄改变。
  const [id] = useState(() => editing?.id ?? crypto.randomUUID())
  const [type, setType] = useState<EntryType>(editing?.type === 'income' ? 'income' : 'expense')
  const [amountText, setAmountText] = useState(editing ? formatSen(editing.amountSen).replaceAll(',', '') : '')
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '')
  const [accountId, setAccountId] = useState(() => editing?.accountId ?? defaultAccount('expense'))
  const [outing, setOuting] = useState(editing?.isOuting ?? false)
  const [tripName, setTripName] = useState((editing?.tripId && tripById.get(editing.tripId)?.name) || '')
  const [date, setDate] = useState(() => editing?.date ?? todayInMalaysia())
  const [note, setNote] = useState(editing?.note ?? '')
  const [typingText, setTypingText] = useState(false)

  const { busy, error, setError, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/')

  const category = categoryById.get(categoryId)
  const isPlay = category?.systemKey === 'play'
  const isOuting = type === 'expense' && (isPlay || outing)
  const amount = parseAmount(amountText)
  const account = accountById.get(accountId)
  const shownAccounts = accounts.filter((a) => a.archivedAt === null || a.id === editing?.accountId)
  const shownCategories = categories.filter(
    (c) => c.kind === type && (c.archivedAt === null || c.id === editing?.categoryId))

  const recentTrips = useMemo(() => {
    const lastUsed = new Map<string, number>()
    for (const t of transactions) {
      if (t.tripId) lastUsed.set(t.tripId, Math.max(lastUsed.get(t.tripId) ?? 0, t.createdAt))
    }
    return [...lastUsed].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([tripId]) => tripById.get(tripId)!.name)
  }, [transactions, tripById])

  const switchType = (next: EntryType) => {
    if (next === type) return
    setType(next)
    setCategoryId('')
    setOuting(false)
    setAccountId(defaultAccount(next))
    setError(null)
  }

  const chooseCategory = (next: string) => {
    // 从「玩」改成别的分类时，「出去玩」回到关闭。
    if (isPlay && next !== categoryId) setOuting(false)
    setCategoryId(next)
    setError(null)
  }

  const changeAmount = (text: string) => {
    setAmountText(text)
    setError(null)
  }

  /** 假设保存后，这个账户的余额。 */
  const balanceAfter = (amountSen: number): number => {
    const draft = {
      ...(editing ?? { toAccountId: null, originalTransactionId: null }),
      id, type, amountSen, date, accountId, deletedAt: null,
    } as Transaction
    return accountBalances(accounts, [...transactions.filter((t) => t.id !== id), draft]).get(accountId)!
  }

  const notice = (() => {
    if (!account || !isValidDate(date)) return null
    if (date < account.openingDate) {
      return `「${account.name}」从${dayLabel(account.openingDate)}开始记。这笔更早，所以只进统计，余额不变。`
    }
    if (type !== 'expense' || !amount.ok) return null
    const after = balanceAfter(amount.sen)
    return after < 0 ? `余额不够，保存后「${account.name}」会变成 ${rm(after)}。仍然可以保存。` : null
  })()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const saved = await run(async () => {
      rule(amount.ok, amount.ok ? '' : MONEY_ERRORS[amount.error])
      const input: EntryInput = {
        type, amountSen: amount.sen, date, accountId, categoryId, isOuting, tripName: isOuting ? tripName : '', note,
      }
      await (editing ? updateEntry(db, id, input) : createEntry(db, id, input))
      toast({ text: `已保存，${account!.name}余额 ${rm(balanceAfter(amount.sen))}` })
    })
    if (saved) goBack()
  }

  const amountError = !amount.ok && !['empty', 'incomplete'].includes(amount.error) ? MONEY_ERRORS[amount.error] : null

  return (
    <form className="entry" onSubmit={(event) => void submit(event)}>
      <div className="entry-top">
        <header className="page-header">
          <button type="button" className="icon-button back" onClick={goBack} aria-label="关闭"><Icon name="close" /></button>
          {editing ? <h1>修改{type === 'income' ? '收入' : '支出'}</h1> : (
            <div className="tabs" role="tablist" aria-label="类型">
              {([['expense', '支出'], ['income', '收入']] as const).map(([value, label]) => (
                <button key={value} type="button" role="tab" aria-selected={type === value}
                  onClick={() => switchType(value)}>{label}</button>
              ))}
            </div>
          )}
        </header>
        <label className="amount-field">
          <span>RM</span>
          {/* inputMode="none"：手机上用下面的键盘，电脑上可以直接打字。 */}
          <input aria-label="金额" inputMode="none" autoComplete="off" autoFocus placeholder="0.00"
            value={amountText} onChange={(event) => changeAmount(event.target.value)} />
        </label>
        <p className="amount-hint" aria-live="polite">
          {amountError ? <span className="bad">{amountError}</span>
            : amount.ok && /[+\-−]/.test(amountText.trim()) ? `= ${formatRM(amount.sen)}` : ''}
        </p>
      </div>

      <div className="entry-fields">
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

        <fieldset>
          <legend>账户</legend>
          <div className="chips">
            {shownAccounts.map((a) => (
              <button key={a.id} type="button" aria-pressed={a.id === accountId} onClick={() => setAccountId(a.id)}>
                {a.name}
              </button>
            ))}
          </div>
        </fieldset>
        {notice && <p className="hint-box" role="note">{notice}</p>}

        {type === 'expense' && (
          <>
            <Switch label="出去玩" checked={isOuting} disabled={isPlay} onChange={setOuting}
              hint={isPlay ? '「玩」分类会自动打开' : isOuting ? '算进玩的预算' : undefined} />
            {isOuting && (
              <div className="trip">
                <input aria-label="出行名称" placeholder="出行名称（选填），例如 槟城旅行" maxLength={20}
                  value={tripName} onChange={(event) => setTripName(event.target.value)}
                  onFocus={() => setTypingText(true)} onBlur={() => setTypingText(false)} />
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

        <div className="date-note">
          <label className="field">日期
            <input type="date" value={date} max={todayInMalaysia()} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label className="field">备注
            <input value={note} maxLength={200} placeholder="选填" onChange={(event) => setNote(event.target.value)}
              onFocus={() => setTypingText(true)} onBlur={() => setTypingText(false)} />
          </label>
        </div>
      </div>

      <div className={typingText ? 'entry-bottom typing' : 'entry-bottom'}>
        <FormError text={error} />
        <Keypad busy={busy} onKey={(key) => changeAmount(pressKey(amountText, key))} />
      </div>
    </form>
  )
}
