import { useNavigate } from 'react-router'
import { rule } from '../../actions/core'
import { budgetNotice } from '../../ui/budget'
import { parseAmount } from '../../domain/money'
import { useLedger } from '../../ui/LedgerContext'
import { useGoBack } from '../../ui/navigation'
import { MONEY_ERRORS } from '../../ui/text'
import { useAction, useToast } from '../../ui/Toast'
import { accountToRecheck, type Draft } from './fields'

/** 保存表单：检查金额、写入、提示结果、回到上一页。出错时留在原地。 */
export function useSave(draft: Draft) {
  const ledger = useLedger()
  const { busy, error, setError, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/')
  const navigate = useNavigate()

  const save = async (accountIds: string[], write: (amountSen: number) => Promise<void>, message: (amountSen: number) => string) => {
    const saved = await run(async () => {
      const amount = parseAmount(draft.amountText)
      rule(amount.ok, amount.ok ? '' : MONEY_ERRORS[amount.error])
      await write(amount.sen)
      const recheck = accountToRecheck(ledger, draft.id, draft.date, accountIds)
      toast({
        text: [message(amount.sen), await budgetNotice(ledger)].filter(Boolean).join('。'),
        action: recheck ? { label: '重新对账', run: () => navigate(`/accounts/${recheck}/reconcile`) } : undefined,
      })
    })
    if (saved) goBack()
  }
  return { busy, error, setError, save }
}
