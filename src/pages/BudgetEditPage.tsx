import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { closeBudget, setBudget } from '../actions/budgets'
import { rule } from '../actions/core'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import { baseAt, newCycleStart, periodAt, weekdayOf, type CycleRule, type Scope } from '../domain/budget'
import { CURRENCIES } from '../domain/currency'
import { todayInMalaysia } from '../domain/date'
import { parseAmount } from '../domain/money'
import { cycleLabel, mainBudgets, scopeName, weekdayLabel } from '../ui/budget'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { dayInText, moneyError, shortWeekday } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { plainAmount } from './entry/fields'
import { t } from '../i18n/t'

export function BudgetEditPage() {
  const { scope } = useParams()
  if (scope !== 'eat' && scope !== 'play') return <Page title={t('预算')} back="/budget"><p className="empty">{t('没有这个预算。')}</p></Page>
  return <BudgetForm key={scope} scope={scope} />
}

/** 一个预算的周期和额度，和另一个互不影响。 */
function BudgetForm({ scope }: { scope: Scope }) {
  const ledger = useLedger()
  const { budgets, budgetCycles } = mainBudgets(ledger)
  const name = scopeName(ledger, scope)
  const today = todayInMalaysia()
  const period = periodAt(budgetCycles, scope, today)
  const current = budgetCycles.find((c) => c.id === period?.cycleId)
  const baseSen = period && baseAt(budgets, scope, period.start)
  const isOpen = baseSen !== null

  // 还没设过时，吃先选每周，玩先选每月 1 号。
  const [kind, setKind] = useState<CycleRule['kind']>(current?.kind ?? (scope === 'eat' ? 'week' : 'month'))
  const [weekday, setWeekday] = useState(() => (current?.kind === 'week' ? current.startDay : weekdayOf(today)))
  const [monthDay, setMonthDay] = useState(current?.kind === 'month' ? current.startDay : 1)
  const [text, setText] = useState(baseSen ? plainAmount(baseSen) : '')
  const [closing, setClosing] = useState(false)
  const { busy, error, setError, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/budget')

  const cycle: CycleRule = { kind, startDay: kind === 'week' ? weekday : monthDay }
  const isSame = period !== null && current?.kind === kind && current.startDay === cycle.startDay
  const start = isSame ? period.start : newCycleStart(budgetCycles, budgets, scope, cycle, today)
  const waiting = budgetCycles.some((c) => c.scope === scope && c.effectiveFrom > today)

  const chooseKind = (next: CycleRule['kind']) => {
    if (next === kind) return
    setKind(next)
    // 每周的额度不适合直接当成每月的。
    setText(next === current?.kind && baseSen ? plainAmount(baseSen) : '')
    setError(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const saved = await run(async () => {
      const amount = parseAmount(text)
      rule(amount.ok, amount.ok ? '' : moneyError(amount.error))
      await setBudget(db, scope, cycle, amount.sen)
    })
    if (!saved) return
    toast({ text: start > today ? t('{name}的预算从{date}起使用新周期', { name, date: dayInText(start) }) : t('{name}的预算已设好', { name }) })
    goBack()
  }
  const close = async () => {
    if (!await run(() => closeBudget(db, scope))) return
    toast({ text: t('{name}的预算已关闭', { name }) })
    goBack()
  }

  const note = start > today
    ? t('新周期从{date}开始，在那之前照旧，也可以取消。结转从 0 开始，没花完的和超支的都不带过去。', { date: dayInText(start) }) + (waiting ? t('@space') + t('之前安排的更换会被取代。') : '')
    : isSame && isOpen ? t('从{date}开始的这一期起生效，之前的不变。', { date: dayInText(start) }) + (waiting ? t('@space') + t('已经安排好的更换不受影响。') : '')
      : isOpen ? t('新周期从今天开始。结转从 0 开始，没花完的和超支的都不带过去。')
        : t(start < today ? '{cycle}。这一期从{date}算起，那天以来的支出也会算进去。' : '{cycle}。这一期从{date}算起。', { cycle: cycleLabel(cycle), date: dayInText(start) })

  return (
    <Page title={t(isOpen ? '修改{name}的预算' : '设置{name}的预算', { name })} back="/budget">
      <form className="form" onSubmit={(event) => void submit(event)}>
        <fieldset>
          <legend>{t('多久算一次')}</legend>
          <div className="chips">
            <button type="button" aria-pressed={kind === 'week'} onClick={() => chooseKind('week')}>{t('每周')}</button>
            <button type="button" aria-pressed={kind === 'month'} onClick={() => chooseKind('month')}>{t('每月')}</button>
          </div>
        </fieldset>
        {kind === 'week' ? (
          <fieldset>
            <legend>{t('从星期几开始，例如拿零花钱那天')}</legend>
            <div className="chips">
              {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                <button key={day} type="button" aria-label={weekdayLabel(day)} aria-pressed={day === weekday}
                  onClick={() => { setWeekday(day); setError(null) }}>{shortWeekday(day)}</button>
              ))}
            </div>
          </fieldset>
        ) : (
          <label className="field">{t('从几号开始')}
            <select value={monthDay} onChange={(event) => { setMonthDay(Number(event.target.value)); setError(null) }}>
              {Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{t('{day} 号', { day: i + 1 })}</option>)}
            </select>
          </label>
        )}
        <label className="field">{t(kind === 'week' ? '每周的额度（{symbol}）' : '每月的额度（{symbol}）', { symbol: CURRENCIES[ledger.mainCurrency].symbol })}
          <input inputMode="decimal" autoComplete="off" value={text}
            onChange={(event) => { setText(event.target.value); setError(null) }} />
        </label>
        <p className="hint-box" role="note">{note}</p>
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>{t('保存')}</button>
        {isOpen && (closing ? (
          <div className="hint-box backup-reminder">
            <p>{t('从这一期起不再提醒，记录和统计不变。以后再开启时，结转从 0 开始。')}</p>
            <div className="button-row">
              <button type="button" className="button-danger" disabled={busy} onClick={() => void close()}>{t('确认关闭')}</button>
              <button type="button" onClick={() => setClosing(false)}>{t('取消')}</button>
            </div>
          </div>
        ) : <button type="button" className="plain" onClick={() => setClosing(true)}>{t('关闭这个预算')}</button>)}
      </form>
    </Page>
  )
}
