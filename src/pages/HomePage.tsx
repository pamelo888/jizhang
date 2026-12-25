import { Link } from 'react-router'
import { updatePreferences } from '../actions/settings'
import { driveFailureToShow, markSignedIn, shouldRemindSignIn } from '../backup/drive'
import { daysWithoutBackup, snoozeBackup } from '../backup/backup'
import { Icon } from '../components/Icon'
import { Page } from '../components/Page'
import { BudgetBar } from '../components/BudgetBar'
import { DebtRow } from '../components/DebtRow'
import { RecordRow } from '../components/RecordRow'
import { db } from '../db/db'
import { currentBudgets, SCOPES } from '../domain/budget'
import { monthOf, todayInMalaysia } from '../domain/date'
import { debtsOf, debtTotals } from '../domain/debts'
import { disposableTotal, monthSummary, newestFirst } from '../domain/ledger'
import { scopeName } from '../ui/budget'
import { AccountMark, HomeArt } from '../themes/art'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'

export function HomePage() {
  const ledger = useLedger()
  const { accounts, activeAccounts, balances, transactions, settings, drive, rm, amount } = ledger
  const budgets = currentBudgets(ledger, todayInMalaysia())
  const month = monthSummary(transactions, monthOf(todayInMalaysia()))
  const recent = [...transactions].sort(newestFirst).slice(0, 5)
  const debts = debtsOf(transactions, todayInMalaysia()).filter((d) => d.leftSen > 0)
  const { iOweSen } = debtTotals(debts)
  const totalSen = disposableTotal(accounts, balances)
  const hidden = settings.hideAmounts
  const now = Date.now()
  // 自动备份成功也算备份过。
  const lastBackupAt = Math.max(settings.lastBackupAt ?? 0, drive?.savedAt ?? 0) || null
  const backupDays = daysWithoutBackup(
    { ...settings, lastBackupAt }, Math.min(...accounts.map((a) => a.createdAt)), now)
  const driveFailure = driveFailureToShow(drive, now)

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
      <div className="overview">
        <div className="hero">
          <HomeArt hidden={hidden} />
          <section className="total" aria-label="可支配总额">
            <p className="muted">可支配总额</p>
            <p className="total-amount" style={{ '--length': rm(totalSen).length }}>{rm(totalSen)}</p>
            {iOweSen > 0 && <p className="muted">{iOweSen <= totalSen ? `其中 ${rm(iOweSen)} 要还给朋友` : `还欠朋友 ${rm(iOweSen)}`}</p>}
          </section>
        </div>

        <ul className="cards" aria-label="账户">
          {activeAccounts.map((account) => (
            <li key={account.id}>
              <Link className="card" to={`/accounts/${account.id}`} style={{ '--tint': account.color }}>
                <span className="card-name"><AccountMark account={account} />{account.name}</span>
                <span className={Math.abs(balances.get(account.id)!) >= 100_000_00 ? 'card-amount long' : 'card-amount'}>{amount(balances.get(account.id)!)}</span>
                {!account.includeInDisposable && <small>不计入</small>}
              </Link>
            </li>
          ))}
          <li className="add-item"><Link className="card card-add" to="/accounts/new"><Icon name="plus" />添加账户</Link></li>
        </ul>
      </div>

      {backupDays !== null && (
        <div className="hint-box backup-reminder" role="note">
          <p>已经 {backupDays} 天没有备份了。手机丢了的话，这几天的账就找不回来。</p>
          <div className="button-row">
            <Link className="button primary" to="/backup">去备份</Link>
            <button type="button" onClick={() => void snoozeBackup(db)}>3 天后再提醒</button>
          </div>
        </div>
      )}

      {driveFailure && (
        <div className="hint-box backup-reminder" role="note">
          <p>自动备份已经超过一天没有成功。{driveFailure}。</p>
          <div className="button-row"><Link className="button" to="/drive">查看自动备份</Link></div>
        </div>
      )}
      {shouldRemindSignIn(drive, now) && (
        <div className="hint-box backup-reminder" role="note">
          <p>请登录一次备份用的 Google 账号。Google 可能会删除两年没有使用的账号，所以每半年提醒一次。</p>
          <div className="button-row">
            <a className="button" href="https://drive.google.com" target="_blank" rel="noreferrer">打开 Google Drive</a>
            <button type="button" onClick={() => void markSignedIn(db)}>已登录</button>
          </div>
        </div>
      )}

      {(budgets.eat ?? budgets.play) && (
        <Link className="panel budget-card home-budget" to="/budget" aria-label="预算进度">
          {SCOPES.map((scope) => budgets[scope] && (
            <BudgetBar key={scope} scope={scope} name={scopeName(ledger, scope)} budget={budgets[scope]} brief />
          ))}
        </Link>
      )}

      {debts.length > 0 && (
        <section className="home-debts" aria-label="欠款">
          <div className="section-title">
            <h2>欠款</h2>
            <Link to="/debts">{debts.length > 3 ? `查看全部 ${debts.length} 笔` : '查看清单'}</Link>
          </div>
          <div className="panel">{debts.slice(0, 3).map((debt) => <DebtRow key={debt.tx.id} debt={debt} />)}</div>
        </section>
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
