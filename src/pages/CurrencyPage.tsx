import { useState } from 'react'
import { setMainCurrency } from '../actions/settings'
import { CurrencyChips } from '../components/CurrencyChips'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import { CURRENCIES } from '../domain/currency'
import { currentBudgets, SCOPES } from '../domain/budget'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { useAction, useToast } from '../ui/Toast'
import { t } from '../i18n/t'

/** 换主要货币，例如毕业回国。先说明会怎样，再确认。 */
export function CurrencyPage() {
  const ledger = useLedger()
  const { mainCurrency } = ledger
  const [chosen, setChosen] = useState(mainCurrency)
  const { busy, error, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/settings')
  const [before, after] = [CURRENCIES[mainCurrency].name, CURRENCIES[chosen].name]
  const [budgets, saved] = [mainCurrency, chosen].map((currency) => {
    const current = currentBudgets({ ...ledger, mainCurrency: currency }, ledger.today)
    return SCOPES.some((scope) => current[scope] !== null)
  }) as [boolean, boolean]

  const save = async () => {
    if (!await run(() => setMainCurrency(db, chosen))) return
    toast({ text: t('主要货币已换成{after}', { after }) })
    goBack()
  }

  return (
    <Page title={t('主要货币')} back="/settings">
      <div className="form">
        <CurrencyChips legend={t('平常主要花哪种钱')} value={chosen} onChange={setChosen} />
        <p className="muted">{t('首页的大字和「吃」「玩」的预算用主要货币。其他货币分开显示，不换算，也不相加。')}</p>
        {chosen !== mainCurrency && (
          <>
            <div className="hint-box" role="note">
              <p>{t('换成{after}后，账户和旧记录都不变，之前记的{before}照样显示{before}。', { after, before })}</p>
              {saved ? <p>{t('会用回你之前设的{after}预算，数字不合适的话再改。', { after })}</p>
                : budgets && <p>{t('预算要用{after}重新设。{before}的预算会留着，换回来时还在。', { after, before })}</p>}
            </div>
            <button type="button" className="primary wide" disabled={busy} onClick={() => void save()}>{t('换成{after}', { after })}</button>
          </>
        )}
        <FormError text={error} />
      </div>
    </Page>
  )
}
