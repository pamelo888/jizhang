import { useState, type FormEvent } from 'react'
import { setUpAccounts } from '../actions/accounts'
import { rule } from '../actions/core'
import { BalanceInput } from '../components/BalanceInput'
import { CurrencyChips } from '../components/CurrencyChips'
import { FormError } from '../components/Page'
import { RestoreBackup } from '../components/RestoreBackup'
import { db } from '../db/db'
import { CURRENCIES, CURRENCY_CODES, type Currency } from '../domain/currency'
import { parseBalance } from '../domain/money'
import { MONEY_ERRORS } from '../ui/text'
import { useAction } from '../ui/Toast'

interface Row { key: string; name: string; balance: string; currency: Currency }
const newRow = (name: string, currency: Currency): Row => ({ key: crypto.randomUUID(), name, balance: '', currency })

/** 各地常用的账户，不合用可以改名或移除。 */
const PRESETS: Record<Currency, string[]> = {
  MYR: ['TNG', 'Maybank', '现金'],
  TWD: ['悠游卡', '银行', '现金'],
  CNY: ['支付宝', '微信', '现金'],
  SGD: ['银行', '现金'],
}
const presetRows = (currency: Currency) => PRESETS[currency].map((name) => newRow(name, currency))

export function SetupPage() {
  const [rows, setRows] = useState(() => presetRows('MYR'))
  const [main, setMain] = useState<Currency>('MYR')
  const [restoring, setRestoring] = useState(false)
  const { busy, error, run } = useAction()

  const change = (key: string, changes: Partial<Row>) =>
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...changes } : row)))

  const chooseMain = (next: Currency) => {
    const untouched = rows.length === PRESETS[main].length
      && rows.every((row, index) => row.name === PRESETS[main][index] && row.balance === '' && row.currency === main)
    // 已经填过的不清掉，只把原本跟着主要货币的一起换。
    setRows(untouched ? presetRows(next) : rows.map((row) => (row.currency === main ? { ...row, currency: next } : row)))
    setMain(next)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const accounts = rows.map(({ name, balance, currency }) => {
        const parsed = parseBalance(balance.trim() === '' ? '0' : balance)
        rule(parsed.ok, parsed.ok ? '' : `${name || '未命名账户'}：${MONEY_ERRORS[parsed.error]}`)
        return { name, currency, openingBalanceSen: parsed.sen }
      })
      await setUpAccounts(db, accounts, Date.now(), main)
    })
  }

  if (restoring) {
    return (
      <div className="setup">
        <h1>从备份恢复</h1>
        <p className="muted">选择之前导出的备份文件，账户和记录会全部回来。</p>
        <RestoreBackup onDone={() => {}} />
        <button type="button" onClick={() => setRestoring(false)}>返回</button>
      </div>
    )
  }

  return (
    <form className="setup" onSubmit={submit}>
      <h1>先填现在有多少钱</h1>
      <p className="muted">打开各个 App 看一眼余额，照着填。没填的当作 0，不用的账户可以移除。</p>
      <CurrencyChips legend="平常主要花哪种钱" value={main} onChange={chooseMain} />
      <p className="muted">首页的总额和预算用它显示。每个账户可以选不同的货币，以后也能换。</p>
      <ul className="setup-list">
        {rows.map((row, index) => (
          <li key={row.key} className="panel">
            <div className="setup-name">
              <input aria-label={`第 ${index + 1} 个账户的名称`} placeholder="账户名称，例如 Grab" maxLength={20}
                value={row.name} onChange={(event) => change(row.key, { name: event.target.value })} />
              <button type="button" className="plain" disabled={rows.length === 1}
                aria-label={`移除${row.name || '这个账户'}`}
                onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}>移除</button>
            </div>
            <BalanceInput id={row.key} label={`${row.name || '新账户'}余额`} value={row.balance}
              unit={(
                <select aria-label={`${row.name || '新账户'}的货币`} value={row.currency}
                  onChange={(event) => change(row.key, { currency: event.target.value as Currency })}>
                  {CURRENCY_CODES.map((code) => <option key={code} value={code}>{CURRENCIES[code].symbol}</option>)}
                </select>
              )}
              onChange={(balance) => change(row.key, { balance })} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setRows((all) => [...all, newRow('', main)])}>添加账户</button>
      <FormError text={error} />
      <button type="submit" className="primary wide" disabled={busy}>开始记账</button>
      <button type="button" className="plain" onClick={() => setRestoring(true)}>我有备份文件，从备份恢复</button>
    </form>
  )
}
