import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import {
  archiveCategory, createCategory, deleteCategory, restoreCategory, updateCategory,
} from '../actions/categories'
import { Icon } from '../components/Icon'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import type { CategoryKind } from '../db/types'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { useAction } from '../ui/Toast'
import { t, type TextKey } from '../i18n/t'

const KINDS = [['expense', '支出分类', '添加支出分类'], ['income', '收入分类', '添加收入分类']] as const satisfies [CategoryKind, TextKey, TextKey][]
const ICONS = [
  '🍜', '☕', '🛒', '🚌', '⛽', '🛍️', '👕', '🧾', '📱', '🏠', '🎡', '🎬', '🎮', '✈️', '💊', '💇',
  '📚', '🎓', '🐱', '🎁', '🏧', '👛', '💼', '💰', '📈', '📦',
]

export function CategoriesPage() {
  const { categories } = useLedger()
  return (
    <Page title={t('分类')} back="/settings">
      {KINDS.map(([kind, title, add]) => (
        <section key={kind}>
          <div className="section-title">
            <h2>{t(title)}</h2>
            <Link to={`/categories/new?kind=${kind}`} aria-label={t(add)}>{t('添加')}</Link>
          </div>
          <div className="panel">
            {categories.filter((c) => c.kind === kind).map((c) => (
              <Link key={c.id} className="row" to={`/categories/${c.id}`}>
                <span className="emoji" aria-hidden="true">{c.icon}</span>
                <span className="row-text"><span>{c.name}</span>{c.archivedAt !== null && <small>{t('已停用')}</small>}</span>
                <Icon name="chevron" />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </Page>
  )
}

export function CategoryEditPage() {
  const { id } = useParams()
  const { categoryById } = useLedger()
  if (id && !categoryById.has(id)) {
    return <Page title={t('分类@one')} back="/categories"><p className="empty">{t('这个分类已经不在了。')}</p></Page>
  }
  return <CategoryForm key={id ?? 'new'} id={id} />
}

function CategoryForm({ id }: { id: string | undefined }) {
  const { categoryById, allTransactions } = useLedger()
  const [params] = useSearchParams()
  const category = id ? categoryById.get(id) : undefined
  const kind = category?.kind ?? (params.get('kind') === 'income' ? 'income' : 'expense')
  const [newId] = useState(() => crypto.randomUUID())
  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? ICONS[ICONS.length - 1]!)
  const { busy, error, run } = useAction()
  const goBack = useGoBack('/categories')
  const used = allTransactions.some((t) => category && t.categoryId === category.id)

  const finish = async (work: () => Promise<void>) => {
    if (await run(work)) goBack()
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void finish(() => category
      ? updateCategory(db, category.id, { name, icon })
      : createCategory(db, newId, kind, { name, icon }))
  }

  return (
    <Page title={category ? t('编辑分类') : kind === 'income' ? t('添加收入分类') : t('添加支出分类')} back="/categories">
      <form className="form" onSubmit={submit}>
        <label className="field">{t('名称')}
          <input value={name} maxLength={20} placeholder={t('例如 咖啡')} onChange={(event) => setName(event.target.value)} />
        </label>
        <fieldset className="icons">
          <legend>{t('图标')}</legend>
          {[...new Set([icon, ...ICONS])].sort((a, b) => ICONS.indexOf(a) - ICONS.indexOf(b)).map((value) => (
            <button key={value} type="button" aria-pressed={icon === value} onClick={() => setIcon(value)}>{value}</button>
          ))}
        </fieldset>
        <FormError text={error} />
        <button type="submit" className="primary wide" disabled={busy}>{t('保存')}</button>
        {category && category.systemKey !== null && <p className="muted">{t('这个分类可以改名，但不能停用。')}</p>}
        {category && category.systemKey === null && (
          category.archivedAt !== null ? (
            <button type="button" className="wide" disabled={busy}
              onClick={() => void finish(() => restoreCategory(db, category.id))}>{t('恢复使用')}</button>
          ) : used ? (
            <>
              <button type="button" className="danger-text wide" disabled={busy}
                onClick={() => void finish(() => archiveCategory(db, category.id))}>{t('停用')}</button>
              <p className="muted">{t('停用后，记账时不再出现，旧记录不变。')}</p>
            </>
          ) : (
            <button type="button" className="danger-text wide" disabled={busy}
              onClick={() => void finish(() => deleteCategory(db, category.id))}>{t('删除')}</button>
          )
        )}
      </form>
    </Page>
  )
}
