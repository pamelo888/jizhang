import { Link, useParams } from 'react-router'
import { cancelPendingCycle } from '../actions/budgets'
import { BudgetBar } from '../components/BudgetBar'
import { FormError, Page } from '../components/Page'
import { RecordList } from '../components/RecordList'
import { db } from '../db/db'
import { addDays, baseAt, budgetHistory, budgetLevel, currentBudgets, scopeOf, SCOPES, type BudgetPeriod, type Scope } from '../domain/budget'
import { CURRENCIES } from '../domain/currency'
import { todayInMalaysia } from '../domain/date'
import { Peek } from '../themes/art'
import { cycleLabel, mainBudgets, periodLabel, scopeName } from '../ui/budget'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'
import { useAction } from '../ui/Toast'
import { t } from '../i18n/t'

export function BudgetPage() {
  const ledger = useLedger()
  return (
    <Page title={t('预算')}>
      <ul className="plain-list">
        {SCOPES.map((scope) => <ScopeCard key={scope} scope={scope} />)}
      </ul>
      <p className="muted stats-tip">
        {t('打开「出去玩」的支出都算{play}，其余分类是「{eat}」的算{eat}，别的支出不占预算。统计里仍按原来的分类算。', { play: scopeName(ledger, 'play'), eat: scopeName(ledger, 'eat') })}
        {ledger.currencies.length > 1 && t('@space') + t('预算只算{currency}的支出，其他货币不占。', { currency: CURRENCIES[ledger.mainCurrency].name })}
      </p>
    </Page>
  )
}

/** 两个预算各有自己的周期和额度，分开显示，分开设置。 */
function ScopeCard({ scope }: { scope: Scope }) {
  const ledger = useLedger()
  const { budgets, budgetCycles } = mainBudgets(ledger)
  const { busy, error, run } = useAction()
  const today = todayInMalaysia()
  const name = scopeName(ledger, scope)
  const budget = currentBudgets(ledger, today)[scope]
  const pending = budgetCycles.find((c) => c.scope === scope && c.effectiveFrom > today)

  if (!budget) {
    return (
      <li className="panel budget-card" aria-label={t('{name}的预算', { name })}>
        <p>{name}<small>{t('还没有设额度。可以自己选每周或每月，没花完的加到下一期，超支的从下一期扣。')}</small></p>
        <div className="button-row"><Link className="button" to={`/budget/${scope}/edit`}>{t('设置{name}的预算', { name })}</Link></div>
      </li>
    )
  }
  const cycle = budgetCycles.find((c) => c.id === budget.cycleId)!
  const daysLeft = Math.round((Date.parse(budget.end) - Date.parse(today)) / 86_400_000) + 1
  const nextBase = pending && baseAt(budgets, scope, pending.effectiveFrom)
  return (
    <li className="panel perch" aria-label={t('{name}的预算', { name })}>
      <Peek mood={budgetLevel(budget) === 0 ? 'happy' : 'worry'} />
      <Link className="budget-card" to={`/budget/${scope}`}>
        <BudgetBar name={name} scope={scope} budget={budget} />
        <small>{periodLabel(budget)}{t('，')}{daysLeft === 1 ? t('今天结束') : t('还有 {days} 天', { days: daysLeft })}</small>
        <BudgetFigures budget={budget} />
      </Link>
      <div className="budget-setting">
        {pending && (
          <div className="hint-box backup-reminder" role="note">
            <p>{nextBase
              ? t('{date}起改成{cycle}，额度 {amount}。在那之前照旧。', { date: dayLabel(pending.effectiveFrom), cycle: cycleLabel(pending), amount: ledger.mainMoney(nextBase) })
              : t('{date}起关闭。在那之前照旧。', { date: dayLabel(pending.effectiveFrom) })}</p>
            <div className="button-row">
              <button type="button" disabled={busy} onClick={() => void run(() => cancelPendingCycle(db, scope))}>{t('取消更换')}</button>
            </div>
          </div>
        )}
        <FormError text={error} />
        <div className="setting-line">
          <span>{cycleLabel(cycle)}</span>
          <Link className="button" to={`/budget/${scope}/edit`} aria-label={t('修改{name}的预算', { name })}>{t('修改')}</Link>
        </div>
      </div>
    </li>
  )
}

function BudgetFigures({ budget }: { budget: BudgetPeriod }) {
  const { mainMoney: rm } = useLedger()
  const { baseSen, carrySen, limitSen } = budget
  return (
    <dl className="budget-figures">
      <div><dt>{t('基础额度')}</dt><dd>{rm(baseSen)}</dd></div>
      <div><dt>{carrySen < 0 ? t('扣上期超支') : t('上期结转')}</dt><dd>{carrySen < 0 ? '−' : '+'}{rm(Math.abs(carrySen))}</dd></div>
      <div><dt>{t('本期上限')}</dt><dd>{rm(Math.max(0, limitSen))}{limitSen < 0 && <small>{t('还差 {amount}', { amount: rm(-limitSen) })}</small>}</dd></div>
    </dl>
  )
}

const SHOWN_PERIODS = 6

/** 一个预算这一期的支出，和前几期的结果。 */
export function BudgetScopePage() {
  const { scope } = useParams()
  const ledger = useLedger()
  const { transactions, mainMoney: rm } = ledger
  const today = todayInMalaysia()
  if (scope !== 'eat' && scope !== 'play') return <Page title={t('预算')} back="/budget"><p className="empty">{t('没有这个预算。')}</p></Page>
  const name = scopeName(ledger, scope)
  const history = budgetHistory(ledger, scope, today)
  const current = history.at(-1)
  if (!current || current.end < today) return <Page title={t('{name}的预算', { name })} back="/budget"><p className="empty">{t('没有设额度。')}</p></Page>
  const records = transactions.filter((t) => (
    t.date >= current.start && t.date <= current.end && scopeOf(t, ledger) === scope))
  const past = history.slice(-1 - SHOWN_PERIODS, -1).reverse()

  return (
    <Page title={t('{name}的预算', { name })} back="/budget">
      <div className="panel budget-card"><BudgetBar name={periodLabel(current)} scope={scope} budget={current} /><BudgetFigures budget={current} /></div>
      <div className="section-title"><h2>{t('这一期的支出')}</h2></div>
      {records.length === 0 ? <p className="muted">{t('还没有。')}</p> : <RecordList transactions={records} />}
      {past.length > 0 && (
        <section aria-label={t('前几期')}>
          <div className="section-title"><h2>{t('前几期')}</h2></div>
          <dl className="status-list">
            {past.map((p) => (
              <div key={p.start}>
                <dt>{periodLabel(p)}<small>{t('用了 {used}，上限 {limit}', { used: rm(p.usedSen), limit: rm(Math.max(0, p.limitSen)) })}</small></dt>
                <dd>{p.leftSen < 0 ? t('超支 {amount}', { amount: rm(-p.leftSen) }) : t('剩 {amount}', { amount: rm(p.leftSen) })}{p.leftSen > p.baseSen && <small>{t('最多结转 {amount}', { amount: rm(p.baseSen) })}</small>}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <p className="muted stats-tip">{t('下一期从{date}开始。', { date: dayLabel(addDays(current.end, 1)) })}</p>
    </Page>
  )
}
