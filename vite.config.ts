import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import pkg from './package.json' with { type: 'json' }

// 正式版在 /jizhang/，测试版在 /jizhang/test/。除了 `--mode production`，一律当作测试版。
const ROOT = '/jizhang/'

export default defineConfig(({ mode }) => {
  const isProduction = mode === 'production'
  const base = isProduction ? ROOT : `${ROOT}test/`
  const name = isProduction ? '记账' : '记账 测试版'
  const icons = isProduction ? 'icons' : 'icons-test'
  const build = (process.env.BUILD_SHA ?? 'local').slice(0, 7)

  return {
    base,
    build: { outDir: `dist/${isProduction ? 'production' : 'test'}` },
    define: { __APP_VERSION__: JSON.stringify(`${pkg.version} (${build})`) },
    plugins: [
      react(),
      {
        name: 'channel-html',
        transformIndexHtml: (html: string) => html.replaceAll('%APP_NAME%', name).replaceAll('%ICON_DIR%', icons),
      },
      VitePWA({
        // 有新版本时由用户点「更新」，不自动刷新，以免打断输入。
        registerType: 'prompt',
        filename: 'sw.js',
        manifest: {
          id: base,
          name,
          short_name: name,
          description: '记录收支、账户余额和欠款，数据存在这台设备上',
          lang: 'zh-CN',
          start_url: base,
          scope: base,
          display: 'standalone',
          background_color: '#f6f7f5',
          theme_color: '#0f6b52',
          icons: [
            { src: `${icons}/192.png`, sizes: '192x192', type: 'image/png' },
            { src: `${icons}/512.png`, sizes: '512x512', type: 'image/png' },
            { src: `${icons}/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,jpg,svg,webp,woff2}', `${icons}/*.png`],
          cleanupOutdatedCaches: true,
          // 测试版的网址在正式版的范围内，正式版离线时不能抢着回应它。
          navigateFallbackDenylist: isProduction ? [new RegExp(`^${ROOT}test(/|$)`)] : [],
        },
      }),
    ],
    test: { include: ['tests/unit/**/*.test.ts'] },
  }
})
