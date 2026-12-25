# 记账

个人使用的网页记账 App。账目存在使用者自己的浏览器里；使用者可以自行连接，自动备份到自己的 Google Drive。**这个仓库是公开的，不要放入真实账目、备份文件或 Google Drive 的连接码。**

- 正式版：https://pamelo888.github.io/jizhang/
- 测试版：https://pamelo888.github.io/jizhang/test/

## 开发

需要 Node.js 22 以上。

```sh
npm ci
npm run dev                                      # 测试版，本机开发
npm run typecheck && npm test                    # 类型和规则测试
npm run build:site -- --production=current       # 构建两个版本到 site/
npm run test:e2e                                 # 真实浏览器测试，要先构建 site/
```

已有 Chromium 时，用 `CHROMIUM_PATH=/路径 npm run test:e2e`；否则先运行 `npx playwright install chromium`。

## 结构

| 位置 | 内容 |
|---|---|
| `src/domain/` | 金额、货币、日期等纯计算，不碰界面和数据库 |
| `src/db/` | 数据结构和 IndexedDB |
| `src/pages/`、`src/components/` | 界面 |
| `src/themes/` | 界面风格：清单、颜色、图画和「更换风格」的小样图 |
| `src/i18n/` | 中文和英文：`en.ts` 是全部译文，`language.ts` 决定用哪种语言 |
| `src/photos/` | 照片的压缩、保存、导出和找回 |
| `src/backup/` | 备份、恢复、CSV 和自动备份 |
| `google-drive/` | 放在备份账号里的脚本和[设置步骤](google-drive/README.md)（[English](google-drive/README.en.md)） |
| `release/production-ref` | 正式版使用哪一次提交 |

## 发布

合并到 `main` 后，测试通过就自动发布测试版。正式版只在 `release/production-ref` 填入 `main` 上的提交编号后才更新。

以下几项一旦有人开始记账就不能改，否则用户会看到一本空账：网址、`src/db/db.ts` 里的数据库名称、已发布的数据库版本定义。

## 画面上的文字

中文原文直接写在程序里，用 `t('保存')` 包起来，再到 `src/i18n/en.ts` 加英文；漏了英文时类型检查和测试都不会通过。句子中间有链接时用 `rich`。

用户自己打的内容不翻译。预设分类在账本里永远存中文名字，只在画面上翻译，所以换语言不会改动账本和备份。

## 添加一种界面风格

1. 在 `src/themes/themes.ts` 的清单加一项，图片放进 `src/themes/images/<风格>/`。
2. 在 `src/themes/themes.css` 写它的颜色；要改排版时另开一个 `<风格>.css`，并在 `src/main.tsx` 引入。
3. 构建后运行 `node scripts/theme-previews.mjs` 重拍小样图，再构建一次。

选了哪种风格和语言只存在这台设备（localStorage），不进账本和备份。已发布的风格 `id` 不要改名，否则选了它的人会变回默认风格。
