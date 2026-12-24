import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ACCOUNT_COLORS, createAccount, deleteAccount, updateAccount } from '../actions/accounts'
import { rule } from '../actions/core'
import { BalanceInput } from '../components/BalanceInput'
import { FormError, Page } from '../components/Page'
import { Switch } from '../components/Switch'
import { db } from '../db/db'
import { todayInMalaysia } from '../domain/date'
import { formatSen, parseBalance } from '../domain/money'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { MONEY_ERRORS } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'

export function AccountEditPage() {
  const { id } = useParams()
  const { accountById } = useLedger()
  if (id && !accountById.has(id)) {
    return <Page title="账户" back="/"><p className="empty">这个账户已经不在了。</p></Page>
  }
  return <AccountForm key={id ?? 'new'} id={id} />
}

function AccountForm({ id }: { id: string | undefined }) {
  const { accounts, accountById, allTransactions } = useLedger()
  const account = id ? accountById.get(id) : undefined
  const [newId] = useState(() => crypto.randomUUID())
  const [name, setName] = useState(account?.name ?? '')
  const [balance, setBalance] = useState(account ? formatSen(account.openingBalanceSen).replaceAll(',', '') : '')
  const [openingDate, setOpeningDate] = useState(account?.openingDate ?? todayInMalaysia())
  const [include, setInclude] = useState(account?.includeInDisposable ?? true)
  const [color, setColor] = useState(account?.color ?? ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length]!)
  const { busy, error, run } = useAction()
  const toast = useToast()
  const navigate = useNavigate()
  const goBack = useGoBack('/')
  const locked = allTransactions.some((t) => account && (t.accountId === account.id || t.toAccountId === account.id))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const saved = await run(async () => {
      const parsed = parseBalance(balance.trim() === '' ? '0' : balance)
      rule(parsed.ok, parsed.ok ? '' : MONEY_ERRORS[parsed.error])
      const input = { name, openingBalanceSen: parsed.sen, openingDate, includeInDisposable: include, color }
      await (account ? updateAccount(db, account.id, input) : createAccount(db, newId, input))
    })
    if (saved) goBack()
  }

  const remove = async () => {
    if (await run(() => deleteAccount(db, account!.id))) {
      toast({ text: `已删除「${account!.name}」` })
      void navigate('/', { replace: true })
    }
  }

  return (
    <Page title={account ? '编辑账户' : '添加账户'} back="/">
      <form className="form" onSubmit={(event) => void submit(event)}>
        <label className="field">名称
          <input value={name} maxLength={20} placeholder="例如 Grab" onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="field">
          <span>初始余额</span>
          <BalanceInput id="opening" label="初始余额" value={balance} disabled={locked} onChange={setBalance} />
        </div>
        <label className="field">从哪天开始记
          <input type="date" value={openingDate} max={todayInMalaysia()} disabled={locked}
            onChange={(event) => setOpeningDate(event.target.value)} />
        </label>
        {locked && <p className="muted">这个账户已有记录，初始余额和开始日期不能再改。</p>}
        <Switch label="计入可支配总额" checked={include} onChange={setInclude}
          hint="关掉后，这里的钱不算进首页的总额" />
        <fieldset className="colors">
          <legend>颜色</legend>
          {ACCOUNT_COLORS.map((value, index) => (
            <input key={value} type="radio" name="color" aria-label={`颜色 ${index + 1}`} style={{ background: value }}
              checked={color === value} onChange={() => setColor(value)} />
          ))}
        </fieldset>
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>保存</button>
        {account && !locked && (
          <button type="button" className="danger-text wide" disabled={busy} onClick={() => void remove()}>删除账户</button>
        )}
      </form>
    </Page>
  )
}
