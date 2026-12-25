import { Link, useParams } from 'react-router'
import { restoreAccount } from '../actions/accounts'
import { FormError, Page } from '../components/Page'
import { RecordList } from '../components/RecordList'
import { db } from '../db/db'
import { useLedger } from '../ui/LedgerContext'
import { useAction } from '../ui/Toast'
import { t } from '../i18n/t'

export function AccountPage() {
  const { id } = useParams()
  const { accountById, balances, transactions, money } = useLedger()
  const { busy, error, run } = useAction()
  const account = accountById.get(id!)
  if (!account) return <Page title={t('账户@one')} back="/"><p className="empty">{t('这个账户已经不在了。')}</p></Page>
  const records = transactions.filter((t) => t.accountId === id || t.toAccountId === id)
  const archived = account.archivedAt !== null

  return (
    <Page title={account.name} back="/">
      <section className="total">
        <p className="muted">{account.includeInDisposable ? t('余额') : t('余额（不计入可支配总额）')}</p>
        <p className="total-amount">{money(balances.get(account.id)!, account.currency)}</p>
      </section>
      {archived && <p className="hint-box">{t('这个账户已归档。首页和记账时不会出现，旧记录都还在。')}</p>}
      <div className="button-row record-actions">
        {archived
          ? <button type="button" className="primary" disabled={busy} onClick={() => void run(() => restoreAccount(db, account.id))}>{t('恢复使用')}</button>
          : <Link className="button primary" to={`/accounts/${id}/reconcile`}>{t('对账')}</Link>}
        <Link className="button" to={`/accounts/${id}/edit`}>{t('编辑')}</Link>
      </div>
      <FormError text={error} />
      {records.length === 0
        ? <p className="empty">{t('这个账户还没有记录。')}</p>
        : <RecordList transactions={records} accountId={account.id} />}
    </Page>
  )
}
