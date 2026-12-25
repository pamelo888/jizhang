import { Link } from 'react-router'
import { Page } from '../components/Page'
import type { Account } from '../db/types'
import { useLedger } from '../ui/LedgerContext'

export function AccountsPage() {
  const { accounts, activeAccounts, balances, amount } = useLedger()
  const archived = accounts.filter((a) => a.archivedAt !== null)
  const list = (items: Account[]) => (
    <div className="panel">
      {items.map((a) => (
        <Link key={a.id} className="row" to={`/accounts/${a.id}`}>
          <span className="row-text"><span>{a.name}</span>{!a.includeInDisposable && <small>不计入可支配总额</small>}</span>
          <span className="money">{amount(balances.get(a.id)!, a.currency)}</span>
        </Link>
      ))}
    </div>
  )
  return (
    <Page title="账户" back="/settings" action={<Link className="button" to="/accounts/new">添加</Link>}>
      {list(activeAccounts)}
      {archived.length > 0 && (
        <section><div className="section-title"><h2>已归档</h2></div>{list(archived)}</section>
      )}
    </Page>
  )
}
