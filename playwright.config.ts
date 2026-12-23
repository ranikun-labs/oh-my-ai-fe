import { defineConfig } from '@playwright/test';

// 빌드 여러 개를 동시에 시험할 때만 포트를 바꾼다.
const port = Number(process.env.DEVAI_E2E_PORT ?? 4173);
// 가입 열림 시험용 빌드(pnpm build:e2e-mock)를 볼 때만 폴더를 바꾼다. 없으면 dist를 본다.
const outDir = process.env.DEVAI_E2E_OUT_DIR ?? 'dist';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: 0,
  reporter: 'line',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'ko-KR',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --outDir ${outDir}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'mobile-375', use: { browserName: 'chromium', viewport: { width: 375, height: 812 } } },
    { name: 'mobile-480', use: { browserName: 'chromium', viewport: { width: 480, height: 812 } } },
    {
      name: 'desktop-1024',
      use: { browserName: 'chromium', viewport: { width: 1024, height: 900 } },
    },
  ],
});
