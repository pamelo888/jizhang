import { Link } from 'react-router'
import { updatePreferences } from '../actions/settings'
import { daysWithoutBackup, snoozeBackup } from '../backup/backup'
import { Icon } from '../components/Icon'
import { Page } from '../components/Page'
import { RecordRow } from '../components/RecordRow'
import { db } from '../db/db'
import { monthOf, todayInMalaysia } from '../domain/date'
import { disposableTotal, monthSummary, newestFirst } from '../domain/ledger'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'

export function HomePage() {
  const { accounts, activeAccounts, balances, transactions, settings, rm, amount } = useLedger()
  const month = monthSummary(transactions, monthOf(todayInMalaysia()))
  const recent = [...transactions].sort(newestFirst).slice(0, 5)
  const hidden = settings.hideAmounts
  const backupDays = daysWithoutBackup(settings, Math.min(...accounts.map((a) => a.createdAt)), Date.now())

  return (
    <Page title="记账" action={
      <div className="header-actions">
        <button type="button" className="icon-button" aria-label="隐藏金额" aria-pressed={hidden}
          onClick={() => void updatePreferences(db, { hideAmounts: !hidden })}>
          <Icon name={hidden ? 'eyeOff' : 'eye'} />
        </button>
        <Link className="icon-button" to="/settings" aria-label="设置"><Icon name="settings" /></Link>
      </div>
    }>
      <section className="total" aria-label="可支配总额">
        <p className="muted">可支配总额</p>
        <p className="total-amount">{rm(disposableTotal(accounts, balances))}</p>
      </section>

      <ul className="cards" aria-label="账户">
        {activeAccounts.map((account) => (
          <li key={account.id}>
            <Link className="card" to={`/accounts/${account.id}`}>
              <span className="card-name"><i style={{ background: account.color }} />{account.name}</span>
              <span className="card-amount">{amount(balances.get(account.id)!)}</span>
              {!account.includeInDisposable && <small>不计入</small>}
            </Link>
          </li>
        ))}
        <li><Link className="card card-add" to="/accounts/new"><Icon name="plus" />添加账户</Link></li>
      </ul>

      {backupDays !== null && (
        <div className="hint-box backup-reminder" role="note">
          <p>已经 {backupDays} 天没有备份了。手机丢了的话，这几天的账就找不回来。</p>
          <div className="button-row">
            <Link className="button primary" to="/backup">去备份</Link>
            <button type="button" onClick={() => void snoozeBackup(db)}>3 天后再提醒</button>
          </div>
        </div>
      )}

      <dl className="month">
        <div><dt>{month.expenseSen < 0 ? '本月净退款' : '本月支出'}</dt><dd>{rm(Math.abs(month.expenseSen))}</dd></div>
        <div><dt>本月收入</dt><dd>{rm(month.incomeSen)}</dd></div>
      </dl>

      <section>
        <div className="section-title">
          <h2>最近记录</h2>
          {transactions.length > 5 && <Link to="/records">查看全部</Link>}
        </div>
        {recent.length === 0
          ? <p className="empty">还没有记录，<Link to="/new">记下第一笔</Link>吧。</p>
          : <div className="panel">{recent.map((tx) => <RecordRow key={tx.id} tx={tx} showDate={dayLabel(tx.date)} />)}</div>}
      </section>
    </Page>
  )
}
