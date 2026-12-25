import { useLedger } from '../../ui/LedgerContext'
import { t } from '../../i18n/t'

/** 填朋友的名字，或点最近用过的。新名字保存时自动加入。 */
export function PersonField({ label, value, onChange }: { label: string; value: string; onChange: (name: string) => void }) {
  const { people, transactions } = useLedger()
  const lastUsed = new Map(people.map((p) => [p.id, p.createdAt]))
  for (const t of transactions) {
    if (t.personId) lastUsed.set(t.personId, Math.max(lastUsed.get(t.personId) ?? 0, t.createdAt))
  }
  const recent = [...people].sort((a, b) => lastUsed.get(b.id)! - lastUsed.get(a.id)!).slice(0, 6)
  return (
    <div className="trip">
      <input aria-label={label} placeholder={t('朋友的名字，例如 阿明')} maxLength={20} value={value}
        onChange={(event) => onChange(event.target.value)} />
      {recent.length > 0 && (
        <div className="chips" aria-label={t('最近的朋友')}>
          {recent.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={name === value.trim()} onClick={() => onChange(name)}>{name}</button>
          ))}
        </div>
      )}
    </div>
  )
}
