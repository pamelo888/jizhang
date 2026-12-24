import { Link } from 'react-router'
import { Page } from '../components/Page'
import { RecordList } from '../components/RecordList'
import { useLedger } from '../ui/LedgerContext'

export function RecordsPage() {
  const { transactions } = useLedger()
  return (
    <Page title="明细" action={<Link className="button" to="/album">美食相册</Link>}>
      {transactions.length === 0
        ? <p className="empty">还没有记录，<Link to="/new">记下第一笔</Link>吧。</p>
        : <RecordList transactions={transactions} />}
    </Page>
  )
}
