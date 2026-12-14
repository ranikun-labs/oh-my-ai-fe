import { expect, test } from '@playwright/test';

// 초대 토큰(#t=)이 주소창에서 지워지고, 외부로 나가거나 화면에 보이지 않는지 확인한다.
const TOKEN = 'e2e-token-7f3a';

test('invite hash token leaves the address bar, never leaves the origin, and is never rendered', async ({
  page,
  baseURL,
}) => {
  // 비교 기준은 scheme·host·port를 모두 포함한 Origin이다. Host만 비교하면 http/https 차이를 놓친다.
  // Referer 헤더 검사는 이 테스트 범위 밖이다(no-referrer 정책은 InvitePage 단위 테스트에서 확인한다).
  const ownOrigin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;
  const origins = new Set<string>();
  const requestUrls: string[] = [];
  page.on('request', (request) => {
    origins.add(new URL(request.url()).origin);
    requestUrls.push(request.url());
  });

  await page.goto(`/invite#t=${TOKEN}`);
  await page.waitForURL(/\/invite$/);

  expect(page.url()).not.toContain(TOKEN);
  expect(new URL(page.url()).hash).toBe('');
  expect([...origins].filter((origin) => origin !== ownOrigin)).toEqual([]);
  expect(requestUrls.some((url) => url.includes(TOKEN))).toBe(false);
  await expect(page.locator('body')).not.toContainText(TOKEN);
  expect(await page.evaluate(() => sessionStorage.getItem('omai.beta.inviteToken'))).toBe(TOKEN);
});
