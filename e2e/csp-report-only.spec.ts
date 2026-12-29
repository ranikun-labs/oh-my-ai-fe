// 웹 CSP Report-Only 위반 확인(RPL-633). 막지 않고 위반만 센다.
// 헤더는 Workers Static Assets가 붙이므로, 빌드 결과의 _headers 줄을 읽어 문서 응답에 같은 값을 붙인다.
// 위반 이벤트(securitypolicyviolation)는 Report-Only에서도 발생하므로 화면마다 0건이어야 한다.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const HUB_ON = env?.DEVAI_DOCUMENT_HUB_E2E === '1';
const OUT_DIR = env?.DEVAI_E2E_OUT_DIR ?? 'dist';
const LINE = /^\s*Content-Security-Policy-Report-Only:\s*(.+)$/m;

function policyOf(): string {
  const file = path.resolve(OUT_DIR, '_headers');
  const found = readFileSync(file, 'utf8').match(LINE)?.[1].trim();
  if (!found) throw new Error(`${file}에 Content-Security-Policy-Report-Only 줄이 없다`);
  return found;
}

// 실제 Google 화면과 실제 API는 부르지 않는다. 다른 주소로 가는 요청은 빈 응답으로 막는다.
async function serveWithHeader(page: Page, testInfo: TestInfo, policy: string) {
  const own = new URL(testInfo.project.use.baseURL ?? 'http://127.0.0.1:4173').origin;
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = seen;
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI || 'inline'} ${event.disposition}`);
    });
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== own) {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    const response = await route.fetch();
    const headers = { ...response.headers() };
    if (request.resourceType() === 'document')
      headers['content-security-policy-report-only'] = policy;
    await route.fulfill({ response, headers });
  });
}

const PUBLIC_PATHS = [
  '/',
  '/login',
  '/beta/signup',
  '/password-reset',
  '/connect',
  '/connect/',
  '/login/',
  '/guide',
  '/guide/',
  '/privacy',
  '/terms',
];
const HUB_PATHS = ['/documents', '/documents/new'];

test.describe('웹 CSP Report-Only 위반', () => {
  for (const route of PUBLIC_PATHS) {
    test(`공개 화면 ${route}에서 위반이 0건이다`, async ({ page }, testInfo) => {
      await serveWithHeader(page, testInfo, policyOf());
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#root')).not.toBeEmpty();
      const violations = await page.evaluate(
        () => (window as unknown as { __csp: string[] }).__csp,
      );
      expect(violations).toEqual([]);
    });
  }

  test('헤더가 실제로 붙은 응답에서 시험한다', async ({ page }, testInfo) => {
    await serveWithHeader(page, testInfo, policyOf());
    const response = await page.goto('/connect');
    expect(response?.headers()['content-security-policy-report-only']).toContain(
      "connect-src 'self' https://api.devai.ranikunlabs.com",
    );
  });

  test('허브 화면(시험 빌드)에서 위반이 0건이다', async ({ page }, testInfo) => {
    test.skip(!HUB_ON, '문서 허브 시험 빌드에서만 돈다.');
    await serveWithHeader(page, testInfo, policyOf());
    for (const route of HUB_PATHS) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const violations = await page.evaluate(
        () => (window as unknown as { __csp: string[] }).__csp,
      );
      expect(violations, route).toEqual([]);
    }
  });
});
