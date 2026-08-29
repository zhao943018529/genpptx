import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results/playwright',
  fullyParallel: false,
  retries: process.env.GITHUB_ACTIONS ? 2 : 0,
  reporter: process.env.GITHUB_ACTIONS ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'pnpm --filter @genpptx/playground dev --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.GITHUB_ACTIONS,
    timeout: 120_000
  }
});
