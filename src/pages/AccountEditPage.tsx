import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ACCOUNT_COLORS, archiveAccount, createAccount, deleteAccount, updateAccount } from '../actions/accounts'
import { rule } from '../actions/core'
import { BalanceInput } from '../components/BalanceInput'
import { CurrencyChips } from '../components/CurrencyChips'
import { FormError, Page } from '../components/Page'
import { Switch } from '../components/Switch'
import { db } from '../db/db'
import { CURRENCIES } from '../domain/currency'
import { todayInMalaysia } from '../domain/date'
import { HOME_ACCOUNTS } from '../domain/ledger'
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
  const { accounts, activeAccounts, accountById, allTransactions, balances, mainCurrency, money } = useLedger()
  const account = id ? accountById.get(id) : undefined
  const [newId] = useState(() => crypto.randomUUID())
  const [name, setName] = useState(account?.name ?? '')
  const [balance, setBalance] = useState(account ? formatSen(account.openingBalanceSen).replaceAll(',', '') : '')
  const [currency, setCurrency] = useState(account?.currency ?? mainCurrency)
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
      const input = { name, openingBalanceSen: parsed.sen, openingDate, includeInDisposable: include, color, currency }
      await (account ? updateAccount(db, account.id, input) : createAccount(db, newId, input))
    })
    if (!saved) return
    if (!account && activeAccounts.length >= HOME_ACCOUNTS) {
      toast({ text: `已添加「${name.trim()}」，首页只显示前 ${HOME_ACCOUNTS} 个，可以在「账户」里调整顺序` })
    }
    goBack()
  }

  const archive = async () => {
    if (await run(() => archiveAccount(db, account!.id))) {
      toast({ text: `已归档「${account!.name}」，可以在设置的「账户」里恢复` })
      void navigate('/', { replace: true })
    }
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
        <CurrencyChips legend="货币" value={currency} disabled={locked} onChange={setCurrency} />
        <div className="field">
          <span>初始余额</span>
          <BalanceInput id="opening" label="初始余额" unit={<span aria-hidden="true">{CURRENCIES[currency].symbol}</span>} value={balance} disabled={locked} onChange={setBalance} />
        </div>
        <label className="field">从哪天开始记
          <input type="date" value={openingDate} max={todayInMalaysia()} disabled={locked}
            onChange={(event) => setOpeningDate(event.target.value)} />
        </label>
        {locked && <p className="muted">这个账户已有记录，货币、初始余额和开始日期不能再改。</p>}
        <Switch label="计入可支配总额" checked={include} onChange={setInclude}
          hint="关掉后，这里的钱不算进首页的总额" />
        {!locked && currency !== mainCurrency && <p className="muted">{CURRENCIES[currency].name}会在首页分开显示，不会和{CURRENCIES[mainCurrency].name}相加。</p>}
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
        {account && locked && account.archivedAt === null && (balances.get(account.id) === 0 ? (
          <>
            <button type="button" className="wide" disabled={busy} onClick={() => void archive()}>归档账户</button>
            <p className="muted">不再用这个账户时可以归档。旧记录都会保留，随时可以恢复。</p>
          </>
        ) : (
          <p className="muted">
            不再用这个账户？里面还有 {money(balances.get(account.id)!, account.currency)}，余额为 0 才能归档。
            可以先把钱转走，或<Link to={`/accounts/${account.id}/reconcile`}>对账</Link>成 0。
          </p>
        ))}
      </form>
    </Page>
  )
}
