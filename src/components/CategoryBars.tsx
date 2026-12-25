import { Link } from 'react-router'
import type { Currency } from '../domain/currency'
import type { CategoryTotal } from '../domain/stats'
import { useLedger } from '../ui/LedgerContext'
import { t } from '../i18n/t'

/** 各分类的金额和占比。长条从同一条线开始，最长的是 100% 宽。 */
export function CategoryBars({ totals, currency, linkTo }: {
  totals: CategoryTotal[]
  currency: Currency
  linkTo: (categoryId: string) => string
}) {
  const { categoryById, money } = useLedger()
  const longest = Math.max(...totals.map((t) => t.share ?? 0))
  return (
    <div className="panel">
      {totals.map(({ categoryId, sen, share }) => {
        const category = categoryById.get(categoryId)!
        return (
          <Link key={categoryId} className="row category-bar" to={linkTo(categoryId)}>
            <span className="emoji" style={{ '--tint': category.color }} aria-hidden="true">{category.icon}</span>
            <span className="row-text">
              <span className="bar-label"><span>{category.name}</span><span className="money">{share === null && `${t('净退款')} `}{money(Math.abs(sen), currency)}</span></span>
              {share !== null && (
                <span className="bar-label">
                  <span className="bar-track"><i style={{ width: `${(share / longest) * 100}%` }} /></span>
                  <small>{share < 0.01 ? t('不到 1') : Math.round(share * 100)}%</small>
                </span>
              )}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
