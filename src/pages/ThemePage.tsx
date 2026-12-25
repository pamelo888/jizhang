import { Page } from '../components/Page'
import { THEMES } from '../themes/themes'
import { setTheme, useTheme } from '../themes/useTheme'

const previews = import.meta.glob<string>('../themes/previews/*.jpg', { eager: true, import: 'default' })

export function ThemePage() {
  const current = useTheme()
  return (
    <Page title="更换风格" back="/settings">
      <p className="muted">点一下就换好。只改这台设备的样子，账目不会变。</p>
      <fieldset className="themes" aria-label="风格">
        {THEMES.map((theme) => (
          <label key={theme.id} className="theme-choice">
            <input type="radio" name="theme" checked={theme.id === current.id} onChange={() => setTheme(theme)} />
            <img src={previews[`../themes/previews/${theme.id}.jpg`]} alt="" width="390" height="585" />
            <span className="theme-name">{theme.name}</span>
            <small>{theme.hint}</small>
          </label>
        ))}
      </fieldset>
    </Page>
  )
}
