// RPL-519: 가입 → 이메일 인증 → 로그인 → 로그인 실패 안내 흐름을 API mock으로 확인한다.
// 승인 Origin을 빌드에 넣은 빌드(VITE_BETA_API_ORIGIN=https://api.devai.ranikunlabs.com)에서 DEVAI_MOCK_E2E=1일 때만 돈다.
// 모든 인증 API는 page.route로 막는다. 실제 DEV 서버는 호출하지 않는다. 실제 계정 E2E는 Owner가 코드를 입력해 따로 한다.
import { expect, test } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const ENABLED = env?.DEVAI_MOCK_E2E === '1';
const API = 'https://api.devai.ranikunlabs.com';
const PASSWORD = 'synthetic-pw-123';
const EMAIL = 'synthetic01@example.test';
const MARKER = 'synthetic-marker-0123456789';

test.skip(!ENABLED, 'DEVAI_MOCK_E2E=1과 승인 Origin 빌드가 있을 때만 돈다.');

test('가입 → 이메일 인증 → 로그인 → 로그인 실패 안내 (API mock)', async ({ page }) => {
  const paths: string[] = [];
  const bodies: string[] = [];
  await page.route(`${API}/api/v1/auth/dev-ai/**`, async (route) => {
    const url = new URL(route.request().url());
    // 로그인 화면을 열 때의 남은 로그인 확인. 이 시험의 이용자는 로그인한 적이 없다.
    if (url.pathname.endsWith('/session/refresh'))
      return route.fulfill({ status: 400, contentType: 'application/json', body: '{}' });
    paths.push(url.pathname);
    bodies.push(route.request().postData() ?? '');
    const json = (status: number, body: string) =>
      route.fulfill({ status, contentType: 'application/json', body });
    if (url.pathname.endsWith('/dev-ai/signup'))
      return json(201, `{"status":"verification_required","signupMarker":"${MARKER}"}`);
    // 가입 직후 첫 인증번호 요청(202 접수). 발송을 확정하지 않는다.
    if (url.pathname.endsWith('/email-verification/request'))
      return json(202, '{"status":"accepted"}');
    if (url.pathname.endsWith('/email-verification/confirm'))
      return json(200, '{"status":"verified"}');
    if (url.pathname.endsWith('/session/login')) return json(403, '{"error":"DEV_AI_NOT_GRANTED"}');
    return json(404, '{"error":"NOT_FOUND"}');
  });

  // 로그인 화면에서 가입으로 들어간다. 로그인이 켜진 빌드라 준비 중·신청 안내가 없어야 한다.
  await page.goto('/login');
  await expect(page.locator('main')).not.toContainText(/준비 중|신청/);
  await page.getByRole('main').getByRole('link', { name: '회원가입' }).click();
  await expect(page).toHaveURL(/\/beta\/signup$/);
  // 주소가 화면보다 먼저 바뀐다. 로그인 화면에도 이메일 칸이 있어 가입 화면이 나온 뒤에 입력한다.
  await expect(page.getByRole('heading', { level: 1, name: '계정 만들기' })).toBeVisible();
  await expect(page.getByLabel('아이디', { exact: true })).toHaveCount(0);
  await page.getByLabel('이메일', { exact: true }).fill(EMAIL);
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByLabel('비밀번호 확인', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /만 14세 이상/ }).check();
  await page.getByRole('checkbox', { name: /이용약관/ }).check();
  await page.getByRole('button', { name: '가입하기' }).click();

  await expect(page).toHaveURL(/\/beta\/signup\/code$/);
  await expect(page.getByText(`입력한 이메일: ${EMAIL}`)).toBeVisible();
  await expect(page.getByLabel('아이디', { exact: true })).toHaveCount(0);
  await page.getByLabel('인증번호 6자리').fill('123456');
  await page.getByRole('button', { name: '인증 확인하기' }).click();
  await expect(page.getByText('이메일 인증이 끝났어요')).toBeVisible();
  await page.getByRole('link', { name: 'Claude에 연결하기' }).click();
  await expect(page).toHaveURL(/\/connect$/);
  await expect(page.getByRole('heading', { name: '3단계 첫 질문을 보내요' })).toBeVisible();

  await page.getByRole('banner').getByRole('link', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(
    page.getByText('아이디·비밀번호가 맞지 않거나 이메일 인증이 완료되지 않았습니다.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: '이메일 인증을 아직 마치지 않았나요?' }),
  ).toBeVisible();
  await expect(page.getByText(/승인 대기|운영자/)).toHaveCount(0);

  expect(paths).toEqual([
    '/api/v1/auth/dev-ai/signup',
    '/api/v1/auth/dev-ai/email-verification/request',
    '/api/v1/auth/dev-ai/email-verification/confirm',
    '/api/v1/auth/dev-ai/session/login',
  ]);
  // 본문은 계약 필드만 있고, URL에는 비밀번호·코드가 없다.
  expect(Object.keys(JSON.parse(bodies[0]))).toEqual([
    'email',
    'password',
    'ageConfirmed',
    'termsAgreed',
    'termsVersion',
    'privacyNoticeVersion',
  ]);
  expect(Object.keys(JSON.parse(bodies[3]))).toEqual(['loginId', 'password']);
  // 가입 응답의 표식이 인증번호 요청과 확인까지 그대로 이어진다.
  expect(JSON.parse(bodies[1])).toEqual({ email: EMAIL, signupMarker: MARKER });
  expect(JSON.parse(bodies[2])).toEqual({ email: EMAIL, signupMarker: MARKER, code: '123456' });
  expect(page.url()).not.toContain(PASSWORD);
  expect(page.url()).not.toContain('123456');
});
