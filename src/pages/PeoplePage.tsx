import { useState } from 'react'
import { deletePerson, renamePerson } from '../actions/people'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import type { Person } from '../db/types'
import { useLedger } from '../ui/LedgerContext'
import { useAction } from '../ui/Toast'
import { t } from '../i18n/t'

export function PeoplePage() {
  const { people, allTransactions } = useLedger()
  return (
    <Page title={t('朋友')} back="/settings">
      {people.length === 0
        ? <p className="empty">{t('记欠款时填的名字会出现在这里。')}</p>
        : (
          <ul className="plain-list">
            {[...people].sort((a, b) => b.createdAt - a.createdAt).map((person) => (
              <PersonRow key={person.id} person={person} count={allTransactions.filter((t) => t.personId === person.id).length} />
            ))}
          </ul>
        )}
    </Page>
  )
}

function PersonRow({ person, count }: { person: Person; count: number }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(person.name)
  const { busy, error, run } = useAction()

  const rename = async () => {
    if (await run(() => renamePerson(db, person.id, name))) setRenaming(false)
  }

  return (
    <li className="panel list-item">
      {renaming ? (
        <form className="button-row" onSubmit={(event) => { event.preventDefault(); void rename() }}>
          <input aria-label={t('朋友的名字')} autoFocus maxLength={20} value={name} onChange={(event) => setName(event.target.value)} />
          <button type="submit" className="primary" disabled={busy}>{t('保存')}</button>
          <button type="button" onClick={() => { setRenaming(false); setName(person.name) }}>{t('取消')}</button>
        </form>
      ) : (
        <>
          <p>{person.name}<small>{t('{count} 笔欠款（包括已结清和回收站里的）', { count })}</small></p>
          <div className="button-row">
            <button type="button" onClick={() => setRenaming(true)}>{t('改名')}</button>
            {count === 0 && (
              <button type="button" className="danger-text" disabled={busy}
                onClick={() => void run(() => deletePerson(db, person.id))}>{t('删除')}</button>
            )}
          </div>
        </>
      )}
      <FormError text={error} />
    </li>
  )
}
