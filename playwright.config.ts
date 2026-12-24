import { defineConfig, devices } from '@playwright/test'

// 本机已有 Chromium 时，用 CHROMIUM_PATH 指定，不必再下载。
const launchOptions = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', launchOptions, actionTimeout: 5000 },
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
