import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

import { documentHubGate } from './scripts/document-hub-gate';
import { legalFieldsGate } from './scripts/legal-fields-gate';

// 게시한 법률 문서 파일의 SHA-256(RPL-393). 웹은 이 값을 서버 응답 sha256과 견준다. 손으로 적지 않고 파일 바이트에서 계산한다.
const LEGAL_DOCUMENT_FILES = {
  'terms:1.0': 'src/legal/terms-1.0.json',
  'privacy:1.0': 'src/legal/privacy-1.0.json',
  'privacy:1.1': 'src/legal/privacy-1.1.json',
  'privacy:1.2': 'src/legal/privacy-1.2.json',
} as const;
const LEGAL_DOCUMENT_SHA256 = Object.fromEntries(
  Object.entries(LEGAL_DOCUMENT_FILES).map(([key, file]) => [
    key,
    createHash('sha256')
      .update(readFileSync(path.resolve(__dirname, file)))
      .digest('hex'),
  ]),
);

export default defineConfig({
  plugins: [react(), tailwindcss(), legalFieldsGate(), documentHubGate()],
  define: {
    __LEGAL_DOCUMENT_SHA256__: JSON.stringify(LEGAL_DOCUMENT_SHA256),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    css: true,
    // e2e/는 Playwright 전용 스펙 — Vitest의 기본 include 패턴(*.spec.ts)에 걸려
    // test.describe()가 Vitest 러너 안에서 실행되며 죽는 것을 방지한다.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
