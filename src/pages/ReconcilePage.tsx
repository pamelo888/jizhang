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
import { moneyError } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { rich, t } from '../i18n/t'

export function ReconcilePage() {
  const { id } = useParams()
  const { activeAccounts } = useLedger()
  const account = activeAccounts.find((a) => a.id === id)
  if (!account) return <Page title={t('对账')} back="/"><p className="empty">{t('这个账户已归档，或已经不在了。')}</p></Page>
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
  const differenceText = t(difference < 0 ? '少了 {amount}' : '多了 {amount}', { amount: rm(Math.abs(difference)) })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const done = await run(async () => {
      rule(actual.ok, actual.ok ? '' : moneyError(actual.error))
      if (difference !== 0 && !confirming) {
        setConfirming(true)
        return
      }
      const adjusted = await reconcileAccount(db, recordId, account.id, actual.sen)
      toast({ text: adjusted === 0 ? t('余额一致，不用调整') : t('已调整，{account}余额 {amount}', { account: account.name, amount: rm(actual.sen) }) })
    })
    if (done && (confirming || difference === 0)) goBack()
  }

  return (
    <Page title={t('{account}对账', { account: account.name })} back={`/accounts/${account.id}`}>
      <form className="form" onSubmit={(event) => void submit(event)}>
        <dl className="status-list"><div><dt>{t('App 里的余额')}</dt><dd>{rm(balance)}</dd></div></dl>
        <div className="field">
          <span>{t('现在实际有多少')}</span>
          <BalanceInput id="actual" label={t('实际余额')} unit={<span aria-hidden="true">{CURRENCIES[account.currency].symbol}</span>} value={text}
            onChange={(value) => { setText(value); setConfirming(false); setError(null) }} />
        </div>
        {confirming && difference !== 0 && (
          <div className="hint-box" role="note">
            <p><strong>{differenceText}</strong></p>
            <p>{rich('先想一想：有没有漏记的支出，或忘了记朋友的钱？可以先{expense}或{debt}，再回来对账。', {
              expense: <Link to="/new">{t('补记支出')}</Link>, debt: <Link to="/new?type=debt">{t('补记欠款')}</Link>,
            })}</p>
            <p>{t('想不起来就确认调整。这笔差额不会算进收入或支出。')}</p>
          </div>
        )}
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>{confirming && difference !== 0 ? t('确认调整') : t('对账')}</button>
      </form>
    </Page>
  )
}
