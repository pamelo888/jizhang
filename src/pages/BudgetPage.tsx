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

export function BudgetPage() {
  const ledger = useLedger()
  return (
    <Page title="预算">
      <ul className="plain-list">
        {SCOPES.map((scope) => <ScopeCard key={scope} scope={scope} />)}
      </ul>
      <p className="muted stats-tip">
        打开「出去玩」的支出都算{scopeName(ledger, 'play')}，其余分类是「{scopeName(ledger, 'eat')}」的算{scopeName(ledger, 'eat')}，别的支出不占预算。
        统计里仍按原来的分类算。{ledger.currencies.length > 1 && `预算只算${CURRENCIES[ledger.mainCurrency].name}的支出，其他货币不占。`}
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
      <li className="panel budget-card" aria-label={`${name}的预算`}>
        <p>{name}<small>还没有设额度。可以自己选每周或每月，没花完的加到下一期，超支的从下一期扣。</small></p>
        <div className="button-row"><Link className="button" to={`/budget/${scope}/edit`}>设置{name}的预算</Link></div>
      </li>
    )
  }
  const cycle = budgetCycles.find((c) => c.id === budget.cycleId)!
  const daysLeft = Math.round((Date.parse(budget.end) - Date.parse(today)) / 86_400_000) + 1
  const nextBase = pending && baseAt(budgets, scope, pending.effectiveFrom)
  return (
    <li className="panel perch" aria-label={`${name}的预算`}>
      <Peek mood={budgetLevel(budget) === 0 ? 'happy' : 'worry'} />
      <Link className="budget-card" to={`/budget/${scope}`}>
        <BudgetBar name={name} scope={scope} budget={budget} />
        <small>{periodLabel(budget)}，{daysLeft === 1 ? '今天结束' : `还有 ${daysLeft} 天`}</small>
        <BudgetFigures budget={budget} />
      </Link>
      <div className="budget-setting">
        {pending && (
          <div className="hint-box backup-reminder" role="note">
            <p>{dayLabel(pending.effectiveFrom)}起{nextBase ? `改成${cycleLabel(pending)}，额度 ${ledger.mainMoney(nextBase)}` : '关闭'}。在那之前照旧。</p>
            <div className="button-row">
              <button type="button" disabled={busy} onClick={() => void run(() => cancelPendingCycle(db, scope))}>取消更换</button>
            </div>
          </div>
        )}
        <FormError text={error} />
        <div className="setting-line">
          <span>{cycleLabel(cycle)}</span>
          <Link className="button" to={`/budget/${scope}/edit`} aria-label={`修改${name}的预算`}>修改</Link>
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
      <div><dt>基础额度</dt><dd>{rm(baseSen)}</dd></div>
      <div><dt>{carrySen < 0 ? '扣上期超支' : '上期结转'}</dt><dd>{carrySen < 0 ? '−' : '+'}{rm(Math.abs(carrySen))}</dd></div>
      <div><dt>本期上限</dt><dd>{rm(Math.max(0, limitSen))}{limitSen < 0 && <small>还差 {rm(-limitSen)}</small>}</dd></div>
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
  if (scope !== 'eat' && scope !== 'play') return <Page title="预算" back="/budget"><p className="empty">没有这个预算。</p></Page>
  const name = scopeName(ledger, scope)
  const history = budgetHistory(ledger, scope, today)
  const current = history.at(-1)
  if (!current || current.end < today) return <Page title={`${name}的预算`} back="/budget"><p className="empty">没有设额度。</p></Page>
  const records = transactions.filter((t) => (
    t.date >= current.start && t.date <= current.end && scopeOf(t, ledger) === scope))
  const past = history.slice(-1 - SHOWN_PERIODS, -1).reverse()

  return (
    <Page title={`${name}的预算`} back="/budget">
      <div className="panel budget-card"><BudgetBar name={periodLabel(current)} scope={scope} budget={current} /><BudgetFigures budget={current} /></div>
      <div className="section-title"><h2>这一期的支出</h2></div>
      {records.length === 0 ? <p className="muted">还没有。</p> : <RecordList transactions={records} />}
      {past.length > 0 && (
        <section aria-label="前几期">
          <div className="section-title"><h2>前几期</h2></div>
          <dl className="status-list">
            {past.map((p) => (
              <div key={p.start}>
                <dt>{periodLabel(p)}<small>用了 {rm(p.usedSen)}，上限 {rm(Math.max(0, p.limitSen))}</small></dt>
                <dd>{p.leftSen < 0 ? `超支 ${rm(-p.leftSen)}` : `剩 ${rm(p.leftSen)}`}{p.leftSen > p.baseSen && <small>最多结转 {rm(p.baseSen)}</small>}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <p className="muted stats-tip">下一期从{dayLabel(addDays(current.end, 1))}开始。</p>
    </Page>
  )
}
