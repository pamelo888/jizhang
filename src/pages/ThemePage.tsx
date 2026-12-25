import { Page } from '../components/Page'
import { THEMES } from '../themes/themes'
import { setTheme, useTheme } from '../themes/useTheme'
import { useLanguage } from '../i18n/language'
import { t } from '../i18n/t'

const previews = import.meta.glob<string>('../themes/previews/**/*.jpg', { eager: true, import: 'default' })

export function ThemePage() {
  const current = useTheme()
  const language = useLanguage()
  return (
    <Page title={t('更换风格')} back="/settings">
      <p className="muted">{t('点一下就换好。只改这台设备的样子，账目不会变。')}</p>
      <fieldset className="themes" aria-label={t('风格')}>
        {THEMES.map((theme) => (
          <label key={theme.id} className="theme-choice">
            <input type="radio" name="theme" checked={theme.id === current.id} onChange={() => setTheme(theme)} />
            <img src={previews[`../themes/previews/${language === 'en' ? 'en/' : ''}${theme.id}.jpg`]} alt="" width="390" height="585" />
            <span className="theme-name">{t(theme.name)}</span>
            <small>{t(theme.hint)}</small>
          </label>
        ))}
      </fieldset>
    </Page>
  )
}
