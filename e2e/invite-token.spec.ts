import { expect, test } from '@playwright/test';

// 초대 토큰(#t=)이 주소창에서 지워지고, 외부로 나가거나 화면에 보이지 않는지 확인한다.
const TOKEN = 'e2e-token-7f3a';

test('invite hash token leaves the address bar, never leaves the origin, and is never rendered', async ({
  page,
  baseURL,
}) => {
  const ownHost = new URL(baseURL ?? 'http://127.0.0.1').host;
  const hosts = new Set<string>();
  const requestUrls: string[] = [];
  page.on('request', (request) => {
    hosts.add(new URL(request.url()).host);
    requestUrls.push(request.url());
  });

  await page.goto(`/invite#t=${TOKEN}`);
  await page.waitForURL(/\/invite$/);

  expect(page.url()).not.toContain(TOKEN);
  expect(new URL(page.url()).hash).toBe('');
  expect([...hosts].filter((host) => host !== ownHost)).toEqual([]);
  expect(requestUrls.some((url) => url.includes(TOKEN))).toBe(false);
  await expect(page.locator('body')).not.toContainText(TOKEN);
  expect(await page.evaluate(() => sessionStorage.getItem('omai.beta.inviteToken'))).toBe(TOKEN);
});
