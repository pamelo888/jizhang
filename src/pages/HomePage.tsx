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
import { CURRENCIES, sortCurrencies, type Currency } from '../domain/currency'
import { monthOf, todayInMalaysia } from '../domain/date'
import { debtsOf, debtTotals } from '../domain/debts'
import { disposableTotal, HOME_ACCOUNTS, monthSummary, newestFirst, spendingCurrencies } from '../domain/ledger'
import { scopeName } from '../ui/budget'
import { AccountMark, HomeArt } from '../themes/art'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'
import { rich, t, translateKnown } from '../i18n/t'

export function HomePage() {
  const ledger = useLedger()
  const { accounts, activeAccounts, balances, transactions, settings, drive, mainCurrency, money, mainMoney, amount } = ledger
  const budgets = currentBudgets(ledger, todayInMalaysia())
  const thisMonth = transactions.filter((t) => monthOf(t.date) === monthOf(todayInMalaysia()))
  const month = monthSummary(thisMonth, monthOf(todayInMalaysia()), mainCurrency)
  const otherMonths = spendingCurrencies(thisMonth, mainCurrency).filter((c) => c !== mainCurrency)
    .map((currency) => ({ currency, ...monthSummary(thisMonth, monthOf(todayInMalaysia()), currency) }))
  const recent = [...transactions].sort(newestFirst).slice(0, 5)
  const debts = debtsOf(transactions, todayInMalaysia()).filter((d) => d.leftSen > 0)
  const totalOf = (currency: Currency) => disposableTotal(accounts, balances, currency)
  const owedNote = (currency: Currency) => {
    const { iOweSen } = debtTotals(debts, currency)
    if (iOweSen === 0) return ''
    return iOweSen <= totalOf(currency) ? t('其中 {amount} 要还给朋友', { amount: money(iOweSen, currency) }) : t('还欠朋友 {amount}', { amount: money(iOweSen, currency) })
  }
  const totalText = mainMoney(totalOf(mainCurrency))
  const counted = activeAccounts.filter((a) => a.includeInDisposable).map((a) => a.currency)
  const otherCurrencies = sortCurrencies(
    [...counted, ...debts.filter((d) => !d.owedToMe).map((d) => d.tx.currency)], mainCurrency).filter((c) => c !== mainCurrency)
  const hidden = settings.hideAmounts
  const now = Date.now()
  // 自动备份成功也算备份过。
  const lastBackupAt = Math.max(settings.lastBackupAt ?? 0, drive?.savedAt ?? 0) || null
  const backupDays = daysWithoutBackup(
    { ...settings, lastBackupAt }, Math.min(...accounts.map((a) => a.createdAt)), now)
  const driveFailure = driveFailureToShow(drive, now)

  return (
    <Page title={t('记账')} action={
      <div className="header-actions">
        <button type="button" className="icon-button" aria-label={t('隐藏金额')} aria-pressed={hidden}
          onClick={() => void updatePreferences(db, { hideAmounts: !hidden })}>
          <Icon name={hidden ? 'eyeOff' : 'eye'} />
        </button>
        <Link className="icon-button" to="/settings" aria-label={t('设置')}><Icon name="settings" /></Link>
      </div>
    }>
      <div className="overview">
        <div className="hero">
          <HomeArt hidden={hidden} />
          <section className="total" aria-label={t('可支配总额')}>
            <p className="muted">{t('可支配总额')}</p>
            <p className="total-amount" style={{ '--length': totalText.length }}>{totalText}</p>
            {owedNote(mainCurrency) && <p className="muted">{owedNote(mainCurrency)}</p>}
            {otherCurrencies.length > 0 && (
              <ul className="other-totals" aria-label={t('其他货币')}>
                {otherCurrencies.map((currency) => (
                  <li key={currency}>
                    {(counted.includes(currency) || !owedNote(currency)) && <strong>{money(totalOf(currency), currency)}</strong>}
                    {owedNote(currency) && <small>{owedNote(currency)}</small>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <ul className="cards" aria-label={t('账户')}>
          {activeAccounts.slice(0, HOME_ACCOUNTS).map((account) => (
            <li key={account.id}>
              <Link className="card" to={`/accounts/${account.id}`} style={{ '--tint': account.color }}>
                <span className="card-name"><AccountMark account={account} />{account.name}</span>
                <span className={amount(balances.get(account.id)!, account.currency).length >= 10 ? 'card-amount long' : 'card-amount'}>{amount(balances.get(account.id)!, account.currency)}</span>
                {!account.includeInDisposable && <small>{t('不计入')}</small>}
              </Link>
            </li>
          ))}
          <li className="add-item">
            {activeAccounts.length > HOME_ACCOUNTS
              ? <Link className="card card-add" to="/accounts">{t('查看全部 {count} 个账户', { count: activeAccounts.length })}<Icon name="chevron" /></Link>
              : <Link className="card card-add" to="/accounts/new"><Icon name="plus" />{t('添加账户')}</Link>}
          </li>
        </ul>
      </div>

      {backupDays !== null && (
        <div className="hint-box backup-reminder" role="note">
          <p>{t('已经 {days} 天没有备份了。手机丢了的话，这几天的账就找不回来。', { days: backupDays })}</p>
          <div className="button-row">
            <Link className="button primary" to="/backup">{t('去备份')}</Link>
            <button type="button" onClick={() => void snoozeBackup(db)}>{t('3 天后再提醒')}</button>
          </div>
        </div>
      )}

      {driveFailure && (
        <div className="hint-box backup-reminder" role="note">
          <p>{t('自动备份已经超过一天没有成功。{reason}。', { reason: translateKnown(driveFailure) })}</p>
          <div className="button-row"><Link className="button" to="/drive">{t('查看自动备份')}</Link></div>
        </div>
      )}
      {shouldRemindSignIn(drive, now) && (
        <div className="hint-box backup-reminder" role="note">
          <p>{t('请登录一次备份用的 Google 账号。Google 可能会删除两年没有使用的账号，所以每半年提醒一次。')}</p>
          <div className="button-row">
            <a className="button" href="https://drive.google.com" target="_blank" rel="noreferrer">{t('打开 Google Drive')}</a>
            <button type="button" onClick={() => void markSignedIn(db)}>{t('已登录')}</button>
          </div>
        </div>
      )}

      {(budgets.eat ?? budgets.play) && (
        <Link className="panel budget-card home-budget" to="/budget" aria-label={t('预算进度')}>
          {SCOPES.map((scope) => budgets[scope] && (
            <BudgetBar key={scope} scope={scope} name={scopeName(ledger, scope)} budget={budgets[scope]} brief />
          ))}
        </Link>
      )}

      {debts.length > 0 && (
        <section className="home-debts" aria-label={t('欠款@many')}>
          <div className="section-title">
            <h2>{t('欠款@many')}</h2>
            <Link to="/debts">{debts.length > 3 ? t('查看全部 {count} 笔', { count: debts.length }) : t('查看清单')}</Link>
          </div>
          <div className="panel">{debts.slice(0, 3).map((debt) => <DebtRow key={debt.tx.id} debt={debt} />)}</div>
        </section>
      )}

      <dl className="month">
        <div><dt>{month.expenseSen < 0 ? t('本月净退款') : t('本月支出')}</dt><dd>{mainMoney(Math.abs(month.expenseSen))}</dd></div>
        <div><dt>{t('本月收入')}</dt><dd>{mainMoney(month.incomeSen)}</dd></div>
      </dl>
      {otherMonths.length > 0 && (
        <ul className="other-months" aria-label={t('本月其他货币')}>
          {otherMonths.map(({ currency, expenseSen, incomeSen }) => (
            <li key={currency}>
              <span>{CURRENCIES[currency].name}</span>
              <span>{expenseSen < 0 ? t('净退款') : t('支出@total')} {money(Math.abs(expenseSen), currency)}</span>
              <span>{t('收入')} {money(incomeSen, currency)}</span>
            </li>
          ))}
        </ul>
      )}

      <section>
        <div className="section-title">
          <h2>{t('最近记录')}</h2>
          {transactions.length > 5 && <Link to="/records">{t('查看全部')}</Link>}
        </div>
        {recent.length === 0
          ? <p className="empty">{rich('还没有记录，{add}吧。', { add: <Link to="/new">{t('记下第一笔')}</Link> })}</p>
          : <div className="panel">{recent.map((tx) => <RecordRow key={tx.id} tx={tx} showDate={dayLabel(tx.date)} />)}</div>}
      </section>
    </Page>
  )
}
