// 组合 GitHub Pages 要发布的整个网站：
//   site/test/  测试版，永远用当前代码
//   site/       正式版，默认是「还没开放」页面
// 用法：node scripts/build-site.mjs [--production=<已构建好的正式版目录> | --production=current]
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, rmSync } from 'node:fs'

const option = process.argv.find((arg) => arg.startsWith('--production='))?.slice('--production='.length)
const build = (script) => execFileSync('npm', ['run', script], { stdio: 'inherit' })

if (option === 'current') build('build:production')
build('build:test')

const production = option === 'current' ? 'dist/production' : option || 'release/not-open'
if (!existsSync(`${production}/index.html`)) throw new Error(`找不到正式版：${production}`)

rmSync('site', { recursive: true, force: true })
cpSync(production, 'site', { recursive: true })
cpSync('dist/test', 'site/test', { recursive: true })
