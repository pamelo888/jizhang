import { Link, useParams } from 'react-router'
import { Page } from '../components/Page'
import { RecordList } from '../components/RecordList'
import { useLedger } from '../ui/LedgerContext'

export function AccountPage() {
  const { id } = useParams()
  const { accountById, balances, transactions, rm } = useLedger()
  const account = accountById.get(id!)
  if (!account) return <Page title="账户" back="/"><p className="empty">这个账户已经不在了。</p></Page>
  const records = transactions.filter((t) => t.accountId === id || t.toAccountId === id)

  return (
    <Page title={account.name} back="/" action={<Link className="button" to={`/accounts/${id}/edit`}>编辑</Link>}>
      <section className="total">
        <p className="muted">余额{!account.includeInDisposable && '（不计入可支配总额）'}</p>
        <p className="total-amount">{rm(balances.get(account.id)!)}</p>
      </section>
      {records.length === 0 ? <p className="empty">这个账户还没有记录。</p> : <RecordList transactions={records} />}
    </Page>
  )
}
