import { useState, type FormEvent } from 'react'
import { cycleStart, startCycle, updateBudgets, type BaseAmounts } from '../actions/budgets'
import { rule } from '../actions/core'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import { baseAt, periodAt, previousStart, SCOPES, weekdayOf, type CycleRule, type Scope } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import { parseAmount } from '../domain/money'
import { cycleLabel, scopeName, weekdayLabel } from '../ui/budget'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { dayLabel, MONEY_ERRORS } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { plainAmount } from './entry/fields'

type Texts = Record<Scope, string>

function AmountFields({ texts, onChange, kind }: { texts: Texts; onChange: (texts: Texts) => void; kind: CycleRule['kind'] }) {
  const ledger = useLedger()
  return SCOPES.map((scope) => (
    <label key={scope} className="field">{scopeName(ledger, scope)}，{kind === 'week' ? '每周' : '每月'}（RM）
      <input inputMode="decimal" autoComplete="off" placeholder="不设就留空" value={texts[scope]}
        onChange={(event) => onChange({ ...texts, [scope]: event.target.value })} />
    </label>
  ))
}

function useAmounts(initial: Texts) {
  const ledger = useLedger()
  const [texts, setTexts] = useState(initial)
  const read = (): BaseAmounts => {
    const amounts: BaseAmounts = { eat: null, play: null }
    for (const scope of SCOPES) {
      if (texts[scope].trim() === '') continue
      const parsed = parseAmount(texts[scope])
      rule(parsed.ok, parsed.ok ? '' : `${scopeName(ledger, scope)}：${MONEY_ERRORS[parsed.error]}`)
      amounts[scope] = parsed.sen
    }
    return amounts
  }
  return { texts, setTexts, read }
}

export function BudgetEditPage() {
  const { budgets, budgetCycles } = useLedger()
  const period = periodAt(budgetCycles, todayInMalaysia())
  const { texts, setTexts, read } = useAmounts(Object.fromEntries(SCOPES.map((scope) => {
    const sen = period && baseAt(budgets, scope, period.start)
    return [scope, sen ? plainAmount(sen) : '']
  })) as Texts)
  const { busy, error, setError, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/budget')
  if (!period) return <Page title="修改额度" back="/budget"><p className="empty">还没有设置预算。</p></Page>
  const cycle = budgetCycles.find((c) => c.id === period.cycleId)!

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (await run(() => updateBudgets(db, read()))) {
      toast({ text: '额度已更新' })
      goBack()
    }
  }
  return (
    <Page title="修改额度" back="/budget">
      <form className="form" onSubmit={(event) => void submit(event)}>
        <AmountFields texts={texts} kind={cycle.kind} onChange={(next) => { setTexts(next); setError(null) }} />
        <p className="muted">从{dayLabel(period.start)}开始的这一期起生效，之前的不变。留空就是关闭；关闭后再开启，结转从 0 开始。</p>
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>保存</button>
      </form>
    </Page>
  )
}

export function BudgetCyclePage() {
  const { budgetCycles } = useLedger()
  const today = todayInMalaysia()
  const isFirst = periodAt(budgetCycles, today) === null
  const [kind, setKind] = useState<CycleRule['kind']>('week')
  const [weekday, setWeekday] = useState(() => weekdayOf(today))
  const [monthDay, setMonthDay] = useState(1)
  const { texts, setTexts, read } = useAmounts({ eat: '', play: '' })
  const { busy, error, setError, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/budget')
  const cycle: CycleRule = { kind, startDay: kind === 'week' ? weekday : monthDay }
  const start = cycleStart(cycle, isFirst, today)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (await run(() => startCycle(db, cycle, read()))) {
      toast({ text: start > today ? `${dayLabel(start)}起使用新周期` : '预算已设好' })
      goBack()
    }
  }
  return (
    <Page title={isFirst ? '设置预算' : '更换周期'} back="/budget">
      <form className="form" onSubmit={(event) => void submit(event)}>
        <fieldset>
          <legend>多久算一次</legend>
          <div className="chips">
            <button type="button" aria-pressed={kind === 'week'} onClick={() => { setKind('week'); setError(null) }}>每周</button>
            <button type="button" aria-pressed={kind === 'month'} onClick={() => { setKind('month'); setError(null) }}>每月</button>
          </div>
        </fieldset>
        {kind === 'week' ? (
          <fieldset>
            <legend>从星期几开始，例如拿零花钱那天</legend>
            <div className="chips">
              {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                <button key={day} type="button" aria-label={weekdayLabel(day)} aria-pressed={day === weekday}
                  onClick={() => { setWeekday(day); setError(null) }}>{weekdayLabel(day).slice(2)}</button>
              ))}
            </div>
          </fieldset>
        ) : (
          <label className="field">从几号开始，例如发薪那天
            <select value={monthDay} onChange={(event) => { setMonthDay(Number(event.target.value)); setError(null) }}>
              {Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{i + 1} 号</option>)}
            </select>
          </label>
        )}
        <AmountFields texts={texts} kind={kind} onChange={(next) => { setTexts(next); setError(null) }} />
        <p className="hint-box" role="note">
          {isFirst
            ? `${cycleLabel(cycle)}。这一期从${dayLabel(previousStart(cycle, today))}算起${start < today ? '，那天以来的支出也会算进去' : ''}。`
            : `新周期从${dayLabel(start)}开始${start > today ? '，在那之前照旧，也可以取消' : ''}。结转从 0 开始，没花完的和超支的都不带过去。`}
        </p>
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>保存</button>
      </form>
    </Page>
  )
}
