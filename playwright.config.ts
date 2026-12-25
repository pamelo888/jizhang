import { defineConfig, devices } from '@playwright/test'

// 本机已有 Chromium 时，用 CHROMIUM_PATH 指定，不必再下载。
const launchOptions = {
  ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
  // 没有 UTF-8 时，Linux 上的 Chromium 会把中文文件名换成 download。
  env: { ...process.env, LC_ALL: 'C.UTF-8' } as Record<string, string>,
}

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  // 第一次打开跟随手机语言，所以要指定；英文画面在 language.spec.ts 里测。
  use: { baseURL: 'http://localhost:4173', locale: 'zh-CN', launchOptions, actionTimeout: 5000 },
  projects: [
    { name: '安卓手机', use: { ...devices['Pixel 7'] } },
    { name: '电脑', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'node scripts/serve-site.mjs',
    url: 'http://localhost:4173/jizhang/',
    reuseExistingServer: false,
  },
})
