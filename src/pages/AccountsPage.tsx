import { Fragment, useState } from 'react'
import { Link } from 'react-router'
import { moveAccount } from '../actions/accounts'
import { Icon } from '../components/Icon'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import type { Account } from '../db/types'
import { HOME_ACCOUNTS } from '../domain/ledger'
import { useLedger } from '../ui/LedgerContext'
import { useAction } from '../ui/Toast'
import { t } from '../i18n/t'

export function AccountsPage() {
  const { accounts, activeAccounts, balances, amount } = useLedger()
  const [ordering, setOrdering] = useState(false)
  const { error, run } = useAction()
  const archived = accounts.filter((a) => a.archivedAt !== null)
  const someHidden = activeAccounts.length > HOME_ACCOUNTS

  const row = (a: Account) => (
    <Link className="row" to={`/accounts/${a.id}`}>
      <span className="row-text"><span>{a.name}</span>{!a.includeInDisposable && <small>{t('不计入可支配总额')}</small>}</span>
      <span className="money">{amount(balances.get(a.id)!, a.currency)}</span>
    </Link>
  )
  const moveButton = (a: Account, direction: 'up' | 'down', disabled: boolean) => (
    <button type="button" className="icon-button" disabled={disabled}
      aria-label={t(direction === 'up' ? '把 {name} 往上移' : '把 {name} 往下移', { name: a.name })}
      onClick={() => void run(() => moveAccount(db, a.id, direction))}><Icon name={direction} /></button>
  )
  const orderRow = (a: Account, index: number) => (
    <div className="row order-row">
      <span className="row-text order-name">{a.name}</span>
      {moveButton(a, 'up', index === 0)}
      {moveButton(a, 'down', index === activeAccounts.length - 1)}
    </div>
  )

  return (
    <Page title={t('账户')} back="/settings" action={<Link className="button" to="/accounts/new">{t('添加')}</Link>}>
      {activeAccounts.length > 1 && (
        <div className="accounts-tools">
          <p className="muted">{someHidden ? t('首页显示前 {count} 个，其余的收在这里', { count: HOME_ACCOUNTS }) : t('首页和记账时都用这个顺序')}</p>
          <button type="button" className={ordering ? 'primary' : ''} onClick={() => setOrdering(!ordering)}>
            {ordering ? t('完成') : t('调整顺序')}
          </button>
        </div>
      )}
      <FormError text={error} />
      <div className="panel">
        {activeAccounts.map((a, index) => (
          <Fragment key={a.id}>
            {someHidden && index === HOME_ACCOUNTS && <p className="home-limit">{t('以下不在首页显示')}</p>}
            {ordering ? orderRow(a, index) : row(a)}
          </Fragment>
        ))}
      </div>
      {archived.length > 0 && (
        <section>
          <div className="section-title"><h2>{t('已归档')}</h2></div>
          <div className="panel">{archived.map((a) => <Fragment key={a.id}>{row(a)}</Fragment>)}</div>
        </section>
      )}
    </Page>
  )
}
