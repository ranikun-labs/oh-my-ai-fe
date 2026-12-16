// 격리 ON 빌드 전용. 신청 기능 플래그를 켠 별도 빌드(BETA_ON_BASE_URL)에서만 돈다. 일반 실행에서는 건너뛴다.
// 운영 플래그는 바꾸지 않는다. 신청 API는 page.route로 막아 실제 서버에 보내지 않는다.
import { expect, test } from '@playwright/test';

// e2e 타입 설정에는 node 타입이 없어서 process를 직접 쓰지 않고 전역에서 읽는다.
const ON_BASE = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
  ?.env?.BETA_ON_BASE_URL;
const API_APPLY = 'https://api.devai.ranikunlabs.com/beta/apply';

test.skip(!ON_BASE, 'BETA_ON_BASE_URL이 없으면 ON 빌드 검사는 건너뛴다.');

test('ON build: submit posts the form body and the URL keeps no query parameters', async ({
  page,
}) => {
  let applyRequest: { method: string; url: string; body: string } | null = null;
  await page.route(API_APPLY, async (route) => {
    applyRequest = {
      method: route.request().method(),
      url: route.request().url(),
      body: route.request().postData() ?? '',
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"status":"received"}',
    });
  });

  await page.goto(`${ON_BASE}/beta`);
  await page.getByLabel('이메일').fill('tester@example.test');
  await page.getByLabel('이름').fill('테스터');
  await page.getByLabel('만 14세 이상입니다').check();
  await page.getByRole('checkbox', { name: /동의해요\(필수\)/ }).check();
  await page.getByRole('button', { name: '신청하기' }).click();

  await expect(page.getByRole('status').filter({ hasText: '신청이 접수됐어요' })).toBeVisible();
  expect(applyRequest).not.toBeNull();
  expect(applyRequest!.method).toBe('POST');
  expect(applyRequest!.url).not.toContain('?');
  const body = JSON.parse(applyRequest!.body) as Record<string, unknown>;
  expect(body.ageConfirmed).toBe(true);
  expect(body.email).toBe('tester@example.test');
  // 요청 본문의 키 집합을 고정한다. consent는 클라이언트 게이트라 본문에 싣지 않는다.
  expect(Object.keys(body).sort()).toEqual(['ageConfirmed', 'email', 'introduction', 'name']);
  expect(new URL(page.url()).search).toBe('');
});

test('ON build: without the required consent box, the submit is blocked and sends zero requests', async ({
  page,
}) => {
  let requestCount = 0;
  await page.route(API_APPLY, async (route) => {
    requestCount += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"status":"received"}',
    });
  });

  await page.goto(`${ON_BASE}/beta`);
  await page.getByLabel('이메일').fill('tester@example.test');
  await page.getByLabel('이름').fill('테스터');
  await page.getByLabel('만 14세 이상입니다').check();
  // 동의 체크박스를 끄고 제출 버튼이 비활성인지, Enter 제출도 막히는지 확인한다.
  await expect(page.getByRole('button', { name: '신청하기' })).toBeDisabled();
  await page.getByLabel('이름').press('Enter');
  await page.waitForLoadState('networkidle');
  expect(requestCount).toBe(0);
});
