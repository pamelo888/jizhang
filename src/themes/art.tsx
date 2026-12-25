import type { Scope } from '../domain/budget'
import type { Mood } from './themes'
import { useTheme } from './useTheme'

/** 这里都只是装饰，读屏软件会跳过。 */

/** 面板上沿的小图，要放在 `.perch` 里。 */
export function Peek({ mood }: { mood: Mood }) {
  const { peek } = useTheme()
  return peek && <img className="peek" src={peek[mood]} alt="" />
}

export function HomeArt({ hidden }: { hidden: boolean }) {
  const { home } = useTheme()
  return home && <img className="home-art" src={hidden ? home.hidden : home.shown} alt="" />
}

export function AccountMark({ account }: { account: { name: string } }) {
  const { mark } = useTheme()
  if (!mark) return null
  return <span className="mark" aria-hidden="true">{mark === 'paw' ? <Paw /> : [...account.name][0]}</span>
}

function Paw() {
  return (
    <svg viewBox="0 0 22 22" fill="currentColor">
      <ellipse cx="4" cy="10" rx="2.3" ry="3" />
      <ellipse cx="8.3" cy="5.2" rx="2.4" ry="3.2" />
      <ellipse cx="13.7" cy="5.2" rx="2.4" ry="3.2" />
      <ellipse cx="18" cy="10" rx="2.3" ry="3" />
      <path d="M11 10c3 0 6 4 5.5 7-.5 3-3.5 2-5.5 2s-5 1-5.5-2c-.5-3 2.5-7 5.5-7z" />
    </svg>
  )
}

const FISH = 6
const DOTS = 10

/** 预算用了多少，`used` 从 0 到 1。 */
export function BudgetMeter({ scope, used, icon }: { scope: Scope; used: number; icon: string }) {
  const { meter } = useTheme()
  const share = Math.min(1, Math.max(0, used))

  if (meter === 'ring') {
    return (
      <span className="meter ring" aria-hidden="true">
        <svg viewBox="0 0 58 58">
          <circle cx="29" cy="29" r="25" pathLength="100" />
          {share > 0 && <circle className="done" cx="29" cy="29" r="25" pathLength="100" strokeDasharray={`${share * 100} 100`} />}
        </svg>
        <span>{icon}</span>
      </span>
    )
  }
  if (meter === 'arc') {
    // 太阳从左边升起，用完就落到右边。
    const angle = Math.PI * (1 - share)
    const [x, y] = [75 + 62 * Math.cos(angle), 74 - 62 * Math.sin(angle)]
    return (
      <span className="meter arc" aria-hidden="true">
        <svg viewBox="0 0 150 84">
          <path d="M13 74A62 62 0 0 1 137 74" />
          <path className="done" d={`M13 74A62 62 0 0 1 ${x} ${y}`} />
          <circle cx={x} cy={y} r="8" />
        </svg>
      </span>
    )
  }
  if (meter === 'dots') {
    const done = Math.round(share * DOTS)
    return (
      <span className="meter dots" aria-hidden="true">
        {Array.from({ length: DOTS }, (_, i) => (
          <svg key={i} viewBox="0 0 15 18">
            <circle cx="7.5" cy="9" r="6" />{i < done && <path d="M2 14 7 6l1 6 5-8" />}
          </svg>
        ))}
      </span>
    )
  }
  if (scope === 'eat') {
    const left = Math.ceil((1 - share) * FISH)
    return (
      <span className="meter fish" aria-hidden="true">
        {Array.from({ length: FISH }, (_, i) => (
          <svg key={i} viewBox="0 0 22 16" className={i < left ? undefined : 'eaten'}>
            <path d="M1 8C4 2 11 1 15 7l6-4v10l-6-4C11 15 4 14 1 8z" fill="currentColor" /><circle cx="5.5" cy="7" r="1.2" fill="#fff" />
          </svg>
        ))}
      </span>
    )
  }
  // 毛线球滚了多远，右边是终点。
  return (
    <span className="meter yarn" style={{ '--share': share }} aria-hidden="true">
      <i />
      <svg viewBox="0 0 28 28">
        <circle cx="14" cy="14" r="13" fill="currentColor" />
        <path d="M3 10q11-6 22-1M2 16q12-7 24-1M5 22q10-6 19-1M8 4q-5 10 1 21M16 2q-5 12 1 24" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </span>
  )
}
