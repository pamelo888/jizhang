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
import { moneyError } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { rich, t } from '../i18n/t'

export function AccountEditPage() {
  const { id } = useParams()
  const { accountById } = useLedger()
  if (id && !accountById.has(id)) {
    return <Page title={t('账户@one')} back="/"><p className="empty">{t('这个账户已经不在了。')}</p></Page>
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
      rule(parsed.ok, parsed.ok ? '' : moneyError(parsed.error))
      const input = { name, openingBalanceSen: parsed.sen, openingDate, includeInDisposable: include, color, currency }
      await (account ? updateAccount(db, account.id, input) : createAccount(db, newId, input))
    })
    if (!saved) return
    if (!account && activeAccounts.length >= HOME_ACCOUNTS) {
      toast({ text: t('已添加「{name}」，首页只显示前 {count} 个，可以在「账户」里调整顺序', { name: name.trim(), count: HOME_ACCOUNTS }) })
    }
    goBack()
  }

  const archive = async () => {
    if (await run(() => archiveAccount(db, account!.id))) {
      toast({ text: t('已归档「{account}」，可以在设置的「账户」里恢复', { account: account!.name }) })
      void navigate('/', { replace: true })
    }
  }

  const remove = async () => {
    if (await run(() => deleteAccount(db, account!.id))) {
      toast({ text: t('已删除「{account}」', { account: account!.name }) })
      void navigate('/', { replace: true })
    }
  }

  return (
    <Page title={account ? t('编辑账户') : t('添加账户')} back="/">
      <form className="form" onSubmit={(event) => void submit(event)}>
        <label className="field">{t('名称')}
          <input value={name} maxLength={20} placeholder={t('例如 Grab')} onChange={(event) => setName(event.target.value)} />
        </label>
        <CurrencyChips legend={t('货币')} value={currency} disabled={locked} onChange={setCurrency} />
        <div className="field">
          <span>{t('初始余额')}</span>
          <BalanceInput id="opening" label={t('初始余额')} unit={<span aria-hidden="true">{CURRENCIES[currency].symbol}</span>} value={balance} disabled={locked} onChange={setBalance} />
        </div>
        <label className="field">{t('从哪天开始记')}
          <input type="date" value={openingDate} max={todayInMalaysia()} disabled={locked}
            onChange={(event) => setOpeningDate(event.target.value)} />
        </label>
        {locked && <p className="muted">{t('这个账户已有记录，货币、初始余额和开始日期不能再改。')}</p>}
        <Switch label={t('计入可支配总额')} checked={include} onChange={setInclude}
          hint={t('关掉后，这里的钱不算进首页的总额')} />
        {!locked && currency !== mainCurrency && <p className="muted">{t('{currency}会在首页分开显示，不会和{main}相加。', { currency: CURRENCIES[currency].name, main: CURRENCIES[mainCurrency].name })}</p>}
        <fieldset className="colors">
          <legend>{t('颜色')}</legend>
          {ACCOUNT_COLORS.map((value, index) => (
            <input key={value} type="radio" name="color" aria-label={t('颜色 {number}', { number: index + 1 })} style={{ background: value }}
              checked={color === value} onChange={() => setColor(value)} />
          ))}
        </fieldset>
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>{t('保存')}</button>
        {account && !locked && (
          <button type="button" className="danger-text wide" disabled={busy} onClick={() => void remove()}>{t('删除账户')}</button>
        )}
        {account && locked && account.archivedAt === null && (balances.get(account.id) === 0 ? (
          <>
            <button type="button" className="wide" disabled={busy} onClick={() => void archive()}>{t('归档账户')}</button>
            <p className="muted">{t('不再用这个账户时可以归档。旧记录都会保留，随时可以恢复。')}</p>
          </>
        ) : (
          <p className="muted">
            {rich('不再用这个账户？里面还有 {amount}，余额为 0 才能归档。可以先把钱转走，或{reconcile}成 0。', {
              amount: money(balances.get(account.id)!, account.currency),
              reconcile: <Link to={`/accounts/${account.id}/reconcile`}>{t('对账@word')}</Link>,
            })}
          </p>
        ))}
      </form>
    </Page>
  )
}
