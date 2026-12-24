import { useState, type FormEvent } from 'react'
import { setUpAccounts } from '../actions/accounts'
import { rule } from '../actions/core'
import { BalanceInput } from '../components/BalanceInput'
import { FormError } from '../components/Page'
import { RestoreBackup } from '../components/RestoreBackup'
import { db } from '../db/db'
import { parseBalance } from '../domain/money'
import { MONEY_ERRORS } from '../ui/text'
import { useAction } from '../ui/Toast'

const newRow = (name: string) => ({ key: crypto.randomUUID(), name, balance: '' })

export function SetupPage() {
  const [rows, setRows] = useState(() => ['TNG', 'Maybank', '现金'].map(newRow))
  const [restoring, setRestoring] = useState(false)
  const { busy, error, run } = useAction()

  const change = (key: string, changes: Partial<{ name: string; balance: string }>) =>
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...changes } : row)))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const accounts = rows.map(({ name, balance }) => {
        const parsed = parseBalance(balance.trim() === '' ? '0' : balance)
        rule(parsed.ok, parsed.ok ? '' : `${name || '未命名账户'}：${MONEY_ERRORS[parsed.error]}`)
        return { name, openingBalanceSen: parsed.sen }
      })
      await setUpAccounts(db, accounts)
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
              onChange={(balance) => change(row.key, { balance })} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setRows((all) => [...all, newRow('')])}>添加账户</button>
      <FormError text={error} />
      <button type="submit" className="primary wide" disabled={busy}>开始记账</button>
      <button type="button" className="plain" onClick={() => setRestoring(true)}>我有备份文件，从备份恢复</button>
    </form>
  )
}
