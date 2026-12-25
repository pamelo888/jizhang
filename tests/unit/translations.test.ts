import { globSync, readFileSync } from 'node:fs'
import { parseSync } from 'vite'
import { expect, it } from 'vitest'
import { EN } from '../../src/i18n/en'

/** 中文字和中文标点。 */
const CHINESE = /[\p{Script=Han}，。、；：？！（）「」]/u

/** 不会出现在画面上，或本来就不翻译的中文。加一项前先想清楚。 */
const NOT_SHOWN: Record<string, RegExp> = {
  // 语言按钮用各自的文字写。
  'src/components/LanguageChips.tsx': /^(中文|语言 \/ Language)$/,
  // Drive 里真正的文件夹名字。
  'src/backup/drive.ts': /^(记账备份|记账测试备份)$/,
  'src/pages/DrivePage.tsx': /^ \/ 账本 $/,
  // 只写进浏览器的错误记录，画面上一律显示「备份文件已损坏」。
  'src/backup/schema.ts': /./,
}

interface Node { type?: string; [key: string]: unknown }

/** 程序里所有写死的中文，不含注释。 */
function chineseIn(file: string): { text: string; bare: boolean }[] {
  const code = readFileSync(file, 'utf8')
  const found: { text: string; bare: boolean }[] = []
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit)
    if (typeof value !== 'object' || value === null) return
    const node = value as Node
    // 抛出 Error 是给开发的人看的；给用户看的一律用 RuleError。
    if (node.type === 'NewExpression' && /Error$/.test((node.callee as { name?: string }).name ?? '')
      && (node.callee as { name: string }).name !== 'RuleError') return
    const text = node.type === 'Literal' || node.type === 'JSXText' ? node.value
      : node.type === 'TemplateElement' ? (node.value as { cooked: string }).cooked : null
    if (typeof text === 'string' && CHINESE.test(text)) found.push({ text, bare: node.type !== 'Literal' })
    for (const child of Object.values(node)) visit(child)
  }
  visit(parseSync(file, code).program.body)
  return found
}

const files = globSync('src/**/*.{ts,tsx}').filter((file) => file !== 'src/i18n/en.ts')

it('画面上的每一句中文都有英文', () => {
  expect(files.length).toBeGreaterThan(50)
  const missing = files.flatMap((file) => chineseIn(file)
    // 直接写在标签之间或 `…` 里的，一定没有经过翻译。
    .filter(({ text, bare }) => (bare || !(text in EN)) && !NOT_SHOWN[file]?.test(text)).map(({ text }) => `${file}: ${text}`))
  expect(missing).toEqual([])
})

it('备份脚本会回复的每一句中文都有英文', () => {
  const replies = [...readFileSync('google-drive/Code.gs', 'utf8').matchAll(/new Error\('(.+?)'\)/g)].map((match) => match[1]!)
  expect(replies.length).toBeGreaterThan(5)
  expect(replies.filter((text) => !(text in EN))).toEqual([])
})

const entries = Object.entries(EN)
const holes = (text: string) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((match) => match[1]!))].sort()

it('英文里没有中文，也没有漏掉要填入的数字和名字', () => {
  expect(entries.filter(([, english]) => CHINESE.test(english) || english.length === 0)).toEqual([])
  expect(entries.filter(([chinese, english]) => holes(chinese).join() !== holes(english).join())).toEqual([])
})

it('没有已经用不到的译文', () => {
  const used = new Set([...files.flatMap(chineseIn).map(({ text }) => text), ...[...readFileSync('google-drive/Code.gs', 'utf8').matchAll(/'(.+?)'/g)].map((m) => m[1]!)])
  expect(entries.map(([chinese]) => chinese).filter((text) => CHINESE.test(text) && !used.has(text))).toEqual([])
})
