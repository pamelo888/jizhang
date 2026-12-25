import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { rule } from '../actions/core'
import { reconcileAccount } from '../actions/reconcile'
import { BalanceInput } from '../components/BalanceInput'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import type { Account } from '../db/types'
import { CURRENCIES } from '../domain/currency'
import { parseBalance } from '../domain/money'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { MONEY_ERRORS } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'

export function ReconcilePage() {
  const { id } = useParams()
  const { activeAccounts } = useLedger()
  const account = activeAccounts.find((a) => a.id === id)
  if (!account) return <Page title="对账" back="/"><p className="empty">这个账户已归档，或已经不在了。</p></Page>
  return <ReconcileForm key={account.id} account={account} />
}

function ReconcileForm({ account }: { account: Account }) {
  const { balances, money } = useLedger()
  const rm = (sen: number) => money(sen, account.currency)
  const [recordId] = useState(() => crypto.randomUUID())
  const [text, setText] = useState('')
  const [confirming, setConfirming] = useState(false)
  const { busy, error, setError, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack(`/accounts/${account.id}`)

  const balance = balances.get(account.id)!
  const actual = parseBalance(text)
  const difference = actual.ok ? actual.sen - balance : 0
  const differenceText = `${difference < 0 ? '少了' : '多了'} ${rm(Math.abs(difference))}`

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const done = await run(async () => {
      rule(actual.ok, actual.ok ? '' : MONEY_ERRORS[actual.error])
      if (difference !== 0 && !confirming) {
        setConfirming(true)
        return
      }
      const adjusted = await reconcileAccount(db, recordId, account.id, actual.sen)
      toast({ text: adjusted === 0 ? '余额一致，不用调整' : `已调整，${account.name}余额 ${rm(actual.sen)}` })
    })
    if (done && (confirming || difference === 0)) goBack()
  }

  return (
    <Page title={`${account.name}对账`} back={`/accounts/${account.id}`}>
      <form className="form" onSubmit={(event) => void submit(event)}>
        <dl className="status-list"><div><dt>App 里的余额</dt><dd>{rm(balance)}</dd></div></dl>
        <div className="field">
          <span>现在实际有多少</span>
          <BalanceInput id="actual" label="实际余额" unit={<span aria-hidden="true">{CURRENCIES[account.currency].symbol}</span>} value={text}
            onChange={(value) => { setText(value); setConfirming(false); setError(null) }} />
        </div>
        {confirming && difference !== 0 && (
          <div className="hint-box" role="note">
            <p><strong>{differenceText}</strong></p>
            <p>先想一想：有没有漏记的支出，或忘了记朋友的钱？可以先<Link to="/new">补记支出</Link>或<Link to="/new?type=debt">补记欠款</Link>，再回来对账。</p>
            <p>想不起来就确认调整。这笔差额不会算进收入或支出。</p>
          </div>
        )}
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>{confirming && difference !== 0 ? '确认调整' : '对账'}</button>
      </form>
    </Page>
  )
}
