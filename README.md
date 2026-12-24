# 记账

个人使用的网页记账 App。账目只存在使用者自己的浏览器里，不会上传。**这个仓库是公开的，不要放入真实账目或备份文件。**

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
| `src/domain/` | 金额、日期等纯计算，不碰界面和数据库 |
| `src/db/` | 数据结构和 IndexedDB |
| `src/pages/`、`src/components/` | 界面 |
| `release/production-ref` | 正式版使用哪一次提交 |

## 发布

合并到 `main` 后，测试通过就自动发布测试版。正式版只在 `release/production-ref` 填入 `main` 上的提交编号后才更新。

以下几项一旦有人开始记账就不能改，否则用户会看到一本空账：网址、`src/db/db.ts` 里的数据库名称、已发布的数据库版本定义。
