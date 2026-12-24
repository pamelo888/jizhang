import { budgetLevel, type BudgetPeriod } from '../domain/budget'
import { budgetState } from '../ui/budget'
import { useLedger } from '../ui/LedgerContext'

/** 进度条，下面用文字说明，不只靠颜色。 */
export function BudgetBar({ name, budget }: { name: string; budget: BudgetPeriod }) {
  const { rm } = useLedger()
  const { limitSen, usedSen } = budget
  const level = budgetLevel(budget)
  const width = level === 2 ? 100 : (usedSen / limitSen) * 100
  return (
    <span className="budget-bar" data-level={level}>
      <span className="bar-label"><span>{name}</span><small>{rm(usedSen)} / {rm(Math.max(0, limitSen))}</small></span>
      <span className="budget-track"><i style={{ width: `${width}%` }} /></span>
      <small>{level > 0 && <b aria-hidden="true">! </b>}{budgetState(budget, rm)}</small>
    </span>
  )
}
