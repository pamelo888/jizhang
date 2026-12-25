import journalHappy from './images/journal/happy.svg'
import journalHide from './images/journal/hide.svg'
import journalOpen from './images/journal/open.svg'
import journalWorry from './images/journal/worry.svg'
import luckyHappy from './images/lucky/happy.svg'
import luckyHide from './images/lucky/hide.svg'
import luckyHome from './images/lucky/home.svg'
import luckyOpen from './images/lucky/open.svg'
import luckyWorry from './images/lucky/worry.svg'
import paperHappy from './images/paper/happy.webp'
import paperHome from './images/paper/lie.webp'
import paperHide from './images/paper/lie-hide.webp'
import paperOpen from './images/paper/open.webp'
import paperWorry from './images/paper/worry.webp'
import cards from './images/wallet/cards.svg'
import type { TextKey } from '../i18n/t'
import oneCard from './images/wallet/one-card.svg'

/** 面板上沿的小图：平常、记账时、预算快用完时。 */
export type Mood = 'happy' | 'open' | 'worry'

export interface Theme {
  /** 会存在使用者的设备里，发布后不要改。 */
  id: string
  name: TextKey
  hint: TextKey
  /** 手机状态栏的颜色。安卓的状态栏图标可能是白色，所以要用深色。 */
  barColor: string
  /** 首页总额旁边的图，和隐藏金额时的样子。 */
  home: { shown: string; hidden: string } | null
  peek: Record<Mood, string> | null
  /** 账户前面的记号。 */
  mark: 'paw' | 'letter' | null
  /** 预算进度的画法。 */
  meter: 'fish' | 'ring' | 'arc' | 'dots'
}

/**
 * 加一种风格：在这里加一项，图放进 images/，颜色写进 themes.css；
 * 版面和共用的 look.css 不同时，再加一个同名的 CSS。第一项是默认风格。
 */
export const THEMES: [Theme, ...Theme[]] = [
  {
    id: 'paper', name: '宣纸', hint: '水墨远山和小猫', barColor: '#2b2e32', mark: 'paw', meter: 'fish',
    home: { shown: paperHome, hidden: paperHide }, peek: { happy: paperHappy, open: paperOpen, worry: paperWorry },
  },
  {
    id: 'lucky', name: '招财猫', hint: '红红火火，抱着金币', barColor: '#8f2c25', mark: 'paw', meter: 'fish',
    home: { shown: luckyHome, hidden: luckyHide }, peek: { happy: luckyHappy, open: luckyOpen, worry: luckyWorry },
  },
  {
    id: 'wallet', name: '皮夹', hint: '墨绿皮革，账户是卡片', barColor: '#0d4335', mark: 'letter', meter: 'ring',
    home: null, peek: { happy: cards, open: cards, worry: oneCard },
  },
  {
    id: 'sky', name: '天色', hint: '吉隆坡的傍晚', barColor: '#4a4288', mark: null, meter: 'arc',
    home: null, peek: null,
  },
  {
    id: 'journal', name: '手帐', hint: '便利贴、胶带和奶茶', barColor: '#3c4a63', mark: null, meter: 'dots',
    home: { shown: journalHappy, hidden: journalHide }, peek: { happy: journalHappy, open: journalOpen, worry: journalWorry },
  },
]

/** 没选过，或选的风格已经不在了，就用默认的。 */
export const findTheme = (id: string | null): Theme => THEMES.find((theme) => theme.id === id) ?? THEMES[0]
