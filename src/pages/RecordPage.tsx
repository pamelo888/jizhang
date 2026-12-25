import { useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { setForgiven } from '../actions/debts'
import { restoreTransaction, trashTransaction } from '../actions/transactions'
import { FormError, Page } from '../components/Page'
import { RecordRow, SignedAmount } from '../components/RecordRow'
import { db } from '../db/db'
import type { Transaction, TransactionType } from '../db/types'
import { todayInMalaysia } from '../domain/date'
import { debtsOf, repaysOf } from '../domain/debts'
import { refundsOf, sumSen } from '../domain/ledger'
import { describe } from '../ui/describe'
import { useLedger } from '../ui/LedgerContext'
import { PhotoThumb } from '../ui/photos'
import { useGoBack } from '../ui/navigation'
import { dayLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { t, type TextKey } from '../i18n/t'

const TITLES: Partial<Record<TransactionType, TextKey>> = {
  expense: '支出', income: '收入', transfer: '转账', refund: '退款', adjustment: '余额调整',
  lend: '朋友欠我', borrow: '我欠朋友', repay: '还款',
}

/** 换到另一笔记录时重新开始，不留下上一笔的「确认删除」和错误提示。 */
export function RecordPage() {
  const { id } = useParams()
  return <RecordDetails key={id} id={id} />
}

function RecordDetails({ id }: { id: string | undefined }) {
  const ledger = useLedger()
  const { busy, error, run } = useAction()
  const toast = useToast()
  const goBack = useGoBack('/records')
  const [confirming, setConfirming] = useState(false)
  const tx = ledger.transactions.find((t) => t.id === id)

  if (!tx) return <Page title={t('记录')} back="/records"><p className="empty">{t('这笔记录已经不在了。')}</p></Page>
  if (tx.parentTransferId) return <Navigate to={`/records/${tx.parentTransferId}`} replace />

  const refunds = refundsOf(ledger.transactions, tx.id)
  const refundLeft = tx.type === 'expense' ? tx.amountSen - sumSen(refunds) : 0
  const debt = debtsOf([tx, ...repaysOf(ledger.transactions, tx.id)], todayInMalaysia())[0]
  const repays = repaysOf(ledger.transactions, tx.id)
  const billId = tx.type === 'expense' ? tx.id : tx.splitExpenseId
  const samePayment = billId === null ? [] : ledger.transactions.filter(
    (t) => t.id !== tx.id && (t.id === billId || t.splitExpenseId === billId))
  const remove = async () => {
    if (samePayment.length > 0 && !confirming) {
      setConfirming(true)
      return
    }
    if (await run(() => trashTransaction(db, tx.id))) {
      toast({ text: t('已移到回收站'), action: { label: t('撤销'), run: () => restoreTransaction(db, tx.id) } })
      goBack()
    }
  }

  return (
    <Page title={t(TITLES[tx.type] ?? '记录')} back="/records">
      <div className="record-head">
        <span className="emoji" aria-hidden="true">{describe(tx, ledger).icon}</span>
        <SignedAmount tx={tx} />
      </div>
      <dl className="status-list">
        {fieldsOf(tx).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>

      {tx.photoIds.length > 0 && (
        <section className="record-photos" aria-label={t('照片@many')}>
          {tx.photoIds.map((photoId, index) => (
            <Link key={photoId} to={`/records/${tx.id}/photos/${photoId}`}><PhotoThumb id={photoId} alt={t('第 {number} 张照片', { number: index + 1 })} /></Link>
          ))}
        </section>
      )}

      {refunds.length > 0 && (
        <section>
          <div className="section-title">
            <h2>{t('退款@many')}</h2>
            <span className="muted">{t('已退 {refunded}，还能退 {left}', { refunded: ledger.money(sumSen(refunds), tx.currency), left: ledger.money(refundLeft, tx.currency) })}</span>
          </div>
          <div className="panel">{refunds.map((r) => <RecordRow key={r.id} tx={r} showDate={dayLabel(r.date)} />)}</div>
        </section>
      )}

      {debt && (
        <section>
          <div className="section-title">
            <h2>{t('还款@many')}</h2>
            <span className="muted">
              {tx.forgivenAt !== null ? t('不用还了') : debt.leftSen === 0 ? t('已还清') : t('已还 {paid}，还剩 {left}', { paid: ledger.money(debt.paidSen, tx.currency), left: ledger.money(debt.leftSen, tx.currency) })}
            </span>
          </div>
          {repays.length > 0 && (
            <div className="panel">{repays.map((r) => <RecordRow key={r.id} tx={r} showDate={dayLabel(r.date)} />)}</div>
          )}
          <div className="button-row record-actions">
            {debt.leftSen > 0 && (
              <>
                <Link className="button primary" to={`/records/${tx.id}/repay`}>{t('记还款')}</Link>
                <button type="button" disabled={busy} onClick={() => void run(() => setForgiven(db, tx.id, true))}>{t('不用还了')}</button>
              </>
            )}
            {tx.forgivenAt !== null && (
              <button type="button" disabled={busy} onClick={() => void run(() => setForgiven(db, tx.id, false))}>{t('撤销「不用还了」')}</button>
            )}
          </div>
          {tx.forgivenAt !== null && (
            <p className="muted">{t('账户余额和统计都没有变。')}{tx.type === 'expense' && t('@space') + t('这笔仍算你的支出，不想算的话，删除它就行。')}</p>
          )}
        </section>
      )}

      {samePayment.length > 0 && (
        <section>
          <div className="section-title"><h2>{t('同一次付款')}</h2></div>
          <div className="panel">{samePayment.map((t) => <RecordRow key={t.id} tx={t} />)}</div>
        </section>
      )}

      <FormError text={error} />
      {confirming && <p className="hint-box" role="note">{t('只会删除这一笔。同一次付款的另外 {count} 笔会留着。', { count: samePayment.length })}</p>}
      <div className="button-row record-actions">
        {tx.type !== 'adjustment' && <Link className={debt ? 'button' : 'button primary'} to={`/records/${tx.id}/edit`}>{t('修改')}</Link>}
        {refundLeft > 0 && <Link className="button" to={`/records/${tx.id}/refund`}>{t('记退款')}</Link>}
        <button type="button" className="danger-text" disabled={busy} onClick={() => void remove()}>{confirming ? t('确认删除') : t('删除')}</button>
      </div>
      {tx.type === 'adjustment' && <p className="muted">{t('余额调整不能修改。数字不对的话，删除后重新对账。')}</p>}
    </Page>
  )

  function fieldsOf(record: Transaction): [string, ReactNode][] {
    const { accountById, categoryById, tripById, personById, transactionById, transactions, money } = ledger
    const name = (accountId: string | null) => {
      const account = accountId ? accountById.get(accountId) : undefined
      return account && `${account.name}${account.archivedAt !== null ? t('（已归档）') : ''}`
    }
    const rows: [string, ReactNode][] = []
    if (record.type === 'transfer') {
      const fee = transactions.find((t) => t.parentTransferId === record.id)
      rows.push([t('从'), name(record.accountId)], [t('到'), name(record.toAccountId)])
      if (record.counterSen !== null) {
        rows.push([t('转出'), money(record.amountSen, record.currency)],
          [t('收到'), money(record.counterSen, accountById.get(record.toAccountId!)!.currency)])
      }
      if (fee) rows.push([t('手续费'), money(fee.amountSen, fee.currency)])
    } else {
      if (record.type === 'refund') {
        const original = transactionById.get(record.originalTransactionId!)!
        rows.push([t('原来的支出'), (
          <Link to={`/records/${original.id}`}>{describe(original, ledger).title} {money(original.amountSen, original.currency)}</Link>
        )])
      } else if (record.type === 'repay') {
        const original = transactionById.get(record.originalTransactionId!)!
        const person = personById.get(original.personId!)!.name
        rows.push([t('原来的欠款'), (
          <Link to={`/records/${original.id}`}>{original.type === 'lend' ? t('{person}欠我', { person }) : t('我欠{person}', { person })} {money(original.amountSen, original.currency)}</Link>
        )])
        if (record.counterSen !== null) rows.push([t('抵掉'), money(record.counterSen, original.currency)])
      } else if (record.categoryId) {
        rows.push([t('分类@one'), categoryById.get(record.categoryId)?.name])
      }
      if (record.personId) rows.push([record.type === 'expense' ? t('谁帮我付') : t('朋友@one'), personById.get(record.personId)!.name])
      if (record.accountId) rows.push([t('账户@one'), name(record.accountId)])
    }
    rows.push([t('日期'), dayLabel(record.date)])
    if (record.isOuting) rows.push([t('出去玩'), (record.tripId && tripById.get(record.tripId)?.name) || t('是')])
    if (record.note) rows.push([t('备注'), record.note])
    return rows
  }
}
