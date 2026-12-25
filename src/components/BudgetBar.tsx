import { budgetLevel, type BudgetPeriod, type Scope } from '../domain/budget'
import { BudgetMeter } from '../themes/art'
import { useTheme } from '../themes/useTheme'
import { budgetState } from '../ui/budget'
import { useLedger } from '../ui/LedgerContext'
import { t } from '../i18n/t'

/** 剩下的钱放大显示，进度按风格画成不同的图，下面用文字说明。`brief` 用在首页，地方小，不写上限。 */
export function BudgetBar({ name, scope, budget, brief = false }: { name: string; scope: Scope; budget: BudgetPeriod; brief?: boolean }) {
  const { mainMoney: rm, categories } = useLedger()
  const { meter } = useTheme()
  const { limitSen, usedSen, leftSen, kind } = budget
  const level = budgetLevel(budget)
  const used = level === 2 ? 1 : usedSen / limitSen
  const leftLabel = leftSen < 0 ? t('超支') : t('还剩')
  const left = rm(Math.abs(leftSen))
  return (
    <span className="budget-bar" data-level={level} data-meter={meter}>
      <span className="bar-label"><span>{name}</span><small>{brief ? leftLabel : `${rm(usedSen)} / ${rm(Math.max(0, limitSen))}`}</small></span>
      <strong className={left.length > 10 ? 'budget-left long' : 'budget-left'}>{!brief && <span>{leftLabel}</span>}{left}</strong>
      <BudgetMeter scope={scope} used={used} icon={categories.find((c) => c.systemKey === scope)!.icon} />
      <small className="budget-state">{level > 0 && <b aria-hidden="true">! </b>}{brief && `${kind === 'week' ? t('每周') : t('每月')} · `}{leftSen > 0 ? t('已用 {percent}%', { percent: Math.floor(used * 100) }) : budgetState(budget, rm)}</small>
    </span>
  )
}
