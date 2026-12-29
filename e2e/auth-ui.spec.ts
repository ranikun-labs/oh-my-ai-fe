// RPL-519: 인증 화면 전체가 같은 폭·중앙축·여백을 쓰는지 실제 브라우저에서 잰다.
// 가입이 열린 화면은 시험용 빌드(pnpm build:e2e-mock)에서 DEVAI_MOCK_E2E=1일 때 돈다. Google을 켠 빌드는 DEVAI_GOOGLE_MOCK_E2E=1도 넣는다.
// 모든 API는 가짜 응답이다. 실제 서버와 Google은 부르지 않는다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const OPEN = env?.DEVAI_MOCK_E2E === '1';
// 로그인·연결만 연 운영 빌드(가입 닫힘).
const LOGIN_ONLY = env?.DEVAI_LOGIN_ONLY_E2E === '1';
const GOOGLE = OPEN && env?.DEVAI_GOOGLE_MOCK_E2E === '1';
const SHOTS = env?.DEVAI_AUTH_SHOTS_DIR;
const API = 'https://api.devai.ranikunlabs.com';
const WIDTHS = [320, 360, 390, 430, 1440];
const SHOT_WIDTHS = [390, 1440];
const MAX_WIDTH = 440;
const PASSWORD = 'synthetic-pw-123';
const HASH = 'b'.repeat(64);
const MARKER = 'synthetic-marker-0123456789';
const ENTRY = `?clientId=devai-claude&interactionUid=uid-1&bindingHash=${HASH}&scope=mcp:read`;
const RETURN_HASH = `#interactionUid=synthetic-uid&bindingHash=${HASH}`;

test.use({
  deviceScaleFactor: 2,
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

type Reply = [status: number, body: string] | 'hang';

const DEFAULT_REPLIES: Record<string, Reply> = {
  '/dev-ai/signup': [201, `{"status":"verification_required","signupMarker":"${MARKER}"}`],
  '/email-verification/request': [202, '{"status":"accepted"}'],
  '/email-verification/confirm': [200, '{"status":"verified"}'],
  '/session/login': [200, '{"accessToken":"synthetic-access"}'],
  '/session/refresh': [200, '{"accessToken":"synthetic-access"}'],
  '/password-reset/request': [202, '{"status":"accepted"}'],
  '/password-reset/confirm': [200, '{"status":"password_changed","loginAvailableAfter":11}'],
  '/consent/token': [
    200,
    '{"consentToken":"synthetic-consent","expiresIn":300,"client":{"name":"Claude (claude.ai)","scopes":"mcp:read"}}',
  ],
};

async function mockApi(page: Page, replies: Record<string, Reply> = {}) {
  const table = Object.entries({ ...DEFAULT_REPLIES, ...replies });
  await page.route(`${API}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = table.find(([suffix]) => path.endsWith(suffix))?.[1];
    if (reply === 'hang') return;
    const [status, body] = reply ?? [404, '{"error":"NOT_FOUND"}'];
    await route.fulfill({ status, contentType: 'application/json', body });
  });
}

async function submitLogin(page: Page) {
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}

async function openConsent(page: Page, replies: Record<string, Reply> = {}) {
  await mockApi(page, replies);
  await page.goto(`/login${ENTRY}`);
  await submitLogin(page);
  await expect(page.getByText('요청 앱', { exact: true })).toBeVisible();
}

async function fillSignup(page: Page) {
  await page.goto('/beta/signup');
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01@example.test');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByLabel('비밀번호 확인', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /만 14세 이상/ }).check();
  await page.getByRole('checkbox', { name: /이용약관/ }).check();
  await page.getByRole('button', { name: '가입하기' }).click();
}

async function signUp(page: Page, replies: Record<string, Reply> = {}) {
  await mockApi(page, replies);
  await fillSignup(page);
  await expect(page).toHaveURL(/\/beta\/signup\/code$/);
  await expect(page.getByLabel('인증번호 6자리')).toBeVisible();
}

async function submitSignupCode(page: Page) {
  await page.getByLabel('인증번호 6자리').fill('123456');
  await page.getByRole('button', { name: '인증 확인하기' }).click();
}

// 예전에 아이디로 가입한 사람이 쓰는 인증 화면. 아이디를 넣고 인증번호를 다시 받는다.
async function requestOldCode(page: Page) {
  await mockApi(page);
  await page.goto('/beta/verify-email');
  await page.getByLabel('아이디', { exact: true }).fill('synthetic01');
  await page.getByRole('button', { name: '인증번호 다시 받기' }).click();
  await expect(page.getByText(/초 뒤에 다시 받을 수 있어요/)).toBeVisible();
}

async function requestReset(page: Page, replies: Record<string, Reply> = {}) {
  await mockApi(page, replies);
  await page.goto('/password-reset');
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01@example.test');
  await page.getByRole('button', { name: '재설정 코드 받기' }).click();
  await expect(page.getByLabel('재설정 코드 6자리')).toBeVisible();
}

async function confirmReset(page: Page) {
  await page.getByLabel('재설정 코드 6자리').fill('123456');
  await page.getByLabel('새 비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByLabel('새 비밀번호 확인', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '비밀번호 바꾸기' }).click();
}

async function openRefusedConsent(page: Page, reply: Reply) {
  await mockApi(page, { '/consent/token': reply });
  await page.goto(`/login${ENTRY}`);
  await submitLogin(page);
}

const PENDING = {
  kind: 'signup',
  maskedEmail: 's***@example.test',
  termsVersion: '1.0',
  ageRequired: true,
  expiresIn: 600,
};
const CONFIRM_NEEDED: Reply = [
  403,
  '{"error":"RECENT_LOGIN_REQUIRED","reason":"connect_confirmation_required"}',
];

async function openGoogleConfirm(page: Page, view: object, replies: Record<string, Reply> = {}) {
  await mockApi(page, {
    '/google/signup': [200, JSON.stringify({ ...PENDING, ...view })],
    ...replies,
  });
  await page.goto('/login/google/confirm?result=signup_confirm');
}

async function requestConnectCode(page: Page, replies: Record<string, Reply> = {}) {
  await mockApi(page, {
    '/consent/token': CONFIRM_NEEDED,
    '/email-code/request': [
      200,
      '{"maskedEmail":"s***@example.test","expiresIn":300,"resendAfter":60}',
    ],
    ...replies,
  });
  await page.goto(`/login${ENTRY}`);
  await submitLogin(page);
  // 화면에 들어오면 메일이 자동으로 한 번 나간다. 버튼은 없다.
  await expect(page.getByLabel('확인 코드 6자리')).toBeVisible();
}

async function openDisconnect(page: Page, hash: string) {
  await page.goto('/privacy');
  await page.evaluate(() =>
    sessionStorage.setItem(
      'omai.disconnect.session',
      JSON.stringify({ disconnectKey: 'synthetic', startedAt: Math.floor(Date.now() / 1000) }),
    ),
  );
  await page.goto(`/oauth/disconnect${hash}`);
}

interface Screen {
  name: string;
  open: (page: Page) => Promise<unknown>;
  see: string | RegExp;
  // login은 로그인이 되는 빌드 모두, open은 가입과 연결 해제까지 켠 시험용 빌드다.
  when?: 'closed' | 'login' | 'open' | 'google';
}

const SCREENS: Screen[] = [
  { name: 'login-start', see: '비밀번호', open: (page) => page.goto('/login') },
  {
    name: 'login-failed',
    when: 'login',
    see: /이메일 인증이 완료되지 않았습니다/,
    open: async (page) => {
      await mockApi(page, { '/session/login': [401, '{}'], '/session/refresh': [400, '{}'] });
      await page.goto('/login');
      await submitLogin(page);
    },
  },
  {
    name: 'login-missing',
    when: 'login',
    see: '이메일 또는 아이디를 입력해 주세요.',
    open: async (page) => {
      await page.goto('/login');
      await page.getByRole('button', { name: '로그인', exact: true }).click();
    },
  },
  {
    name: 'login-from-claude',
    when: 'login',
    see: '로그인하면 연결을 허용할지 물어봐요.',
    open: (page) => page.goto(`/login${ENTRY}`),
  },
  {
    name: 'signup-start',
    when: 'open',
    see: '이메일과 비밀번호로 가입해요. 메일로 받은 인증번호를 입력하면 끝나요.',
    open: (page) => page.goto('/beta/signup'),
  },
  {
    name: 'signup-closed',
    when: 'closed',
    see: /가입은 준비 중이에요/,
    open: (page) => page.goto('/beta/signup'),
  },
  {
    name: 'signup-errors',
    when: 'open',
    see: '이용약관을 확인하고 동의해 주세요.',
    open: async (page) => {
      await page.goto('/beta/signup');
      await page.getByRole('button', { name: '가입하기' }).click();
    },
  },
  {
    name: 'signup-terms-changed',
    when: 'open',
    see: '약관이나 개인정보 처리방침이 바뀌었습니다',
    open: async (page) => {
      await mockApi(page, { '/dev-ai/signup': [409, '{"error":"TERMS_CHANGED"}'] });
      await fillSignup(page);
    },
  },
  {
    name: 'signup-unavailable',
    when: 'open',
    see: '지금은 가입을 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
    open: async (page) => {
      await mockApi(page, { '/dev-ai/signup': [503, '{"error":"temporarily_unavailable"}'] });
      await fillSignup(page);
    },
  },
  {
    name: 'signup-code',
    when: 'open',
    see: '인증번호 요청을 접수했어요. 메일이 오지 않으면 스팸함을 확인해 주세요.',
    open: (page) => signUp(page),
  },
  {
    name: 'signup-code-errors',
    when: 'open',
    see: '메일로 받은 6자리 인증번호를 입력해 주세요.',
    open: async (page) => {
      await signUp(page);
      await page.getByRole('button', { name: '인증 확인하기' }).click();
      await expect(page.locator('#signup-code-error')).toBeVisible();
    },
  },
  {
    name: 'signup-code-invalid',
    when: 'open',
    see: /인증번호가 맞지 않거나 더 이상 쓸 수 없어요/,
    open: async (page) => {
      await signUp(page, { '/email-verification/confirm': [400, '{"error":"invalid_request"}'] });
      await submitSignupCode(page);
    },
  },
  {
    name: 'signup-code-done',
    when: 'open',
    see: '이메일 인증이 끝났어요',
    open: async (page) => {
      await signUp(page);
      await submitSignupCode(page);
    },
  },
  {
    name: 'reset-closed',
    when: 'closed',
    see: /비밀번호 재설정은 준비 중이에요/,
    open: (page) => page.goto('/password-reset'),
  },
  {
    name: 'reset-request',
    when: 'open',
    see: '이메일',
    open: (page) => page.goto('/password-reset'),
  },
  { name: 'reset-confirm', when: 'open', see: '재설정 코드 6자리', open: requestReset },
  {
    name: 'reset-code-invalid',
    when: 'open',
    see: /코드가 맞지 않거나 더 이상 쓸 수 없어요/,
    open: async (page) => {
      await requestReset(page, { '/password-reset/confirm': [403, '{"error":"CODE_INVALID"}'] });
      await confirmReset(page);
    },
  },
  {
    name: 'reset-done',
    when: 'open',
    see: '비밀번호를 바꿨어요',
    open: async (page) => {
      await requestReset(page);
      await confirmReset(page);
    },
  },
  { name: 'verify-start', see: '인증번호 6자리', open: (page) => page.goto('/beta/verify-email') },
  {
    name: 'verify-errors',
    when: 'login',
    see: '인증번호 6자리 숫자를 입력해 주세요.',
    open: async (page) => {
      await page.goto('/beta/verify-email');
      await page.getByRole('button', { name: '인증하기' }).click();
    },
  },
  {
    name: 'verify-resend-wait',
    when: 'open',
    see: /초 뒤에 다시 받을 수 있어요/,
    open: requestOldCode,
  },
  {
    name: 'verify-resend-ready',
    when: 'open',
    see: '인증번호 다시 받기',
    open: async (page) => {
      await page.clock.install();
      await requestOldCode(page);
      await page.clock.runFor(61_000);
      await expect(page.getByRole('button', { name: '인증번호 다시 받기' })).toBeEnabled();
    },
  },
  {
    name: 'verify-done',
    when: 'open',
    see: '이메일 인증이 끝났어요',
    open: async (page) => {
      await requestOldCode(page);
      await page.getByLabel('인증번호 6자리').fill('123456');
      await page.getByRole('button', { name: '인증하기' }).click();
    },
  },
  {
    name: 'google-unavailable',
    when: 'closed',
    see: /아직 열리지 않았어요/,
    open: (page) => page.goto('/login/google/complete'),
  },
  {
    name: 'google-checking',
    when: 'google',
    see: /로그인을 확인하고 있어요/,
    open: async (page) => {
      await mockApi(page, { '/session/refresh': 'hang' });
      await page.goto('/login/google/complete');
    },
  },
  {
    name: 'google-signed-in',
    when: 'google',
    see: '로그인했어요',
    open: async (page) => {
      await mockApi(page);
      await page.goto('/login/google/complete');
    },
  },
  {
    name: 'signed-out',
    when: 'google',
    see: '로그아웃했어요',
    open: async (page) => {
      await mockApi(page, { '/session/logout': [200, '{"status":"refresh_session_closed"}'] });
      await page.goto('/login/google/complete');
      await page.getByRole('button', { name: '로그아웃' }).click();
    },
  },
  {
    name: 'google-email-in-use',
    when: 'google',
    see: '이미 가입된 계정이 있습니다',
    open: (page) => page.goto('/login/google/complete?error=email_in_use'),
  },
  {
    name: 'google-not-granted',
    when: 'google',
    see: '아직 이용할 수 없어요',
    open: (page) => page.goto('/login/google/complete?error=not_granted'),
  },
  {
    name: 'google-error',
    when: 'google',
    see: 'Google 로그인을 마치지 못했어요',
    open: (page) => page.goto('/login/google/complete?error=general_error'),
  },
  {
    name: 'google-confirm-unavailable',
    when: 'closed',
    see: /아직 열리지 않았어요/,
    open: (page) => page.goto('/login/google/confirm?result=signup_confirm'),
  },
  {
    name: 'google-confirm-signup',
    when: 'google',
    see: 's***@example.test',
    open: (page) => openGoogleConfirm(page, {}),
  },
  {
    name: 'google-confirm-unchecked',
    when: 'google',
    see: '이용약관을 확인하고 동의해 주세요.',
    open: async (page) => {
      await openGoogleConfirm(page, {});
      await page.getByRole('button', { name: '가입하기' }).click();
    },
  },
  {
    name: 'google-confirm-terms',
    when: 'google',
    see: '동의하지 않으려면',
    open: (page) => openGoogleConfirm(page, { kind: 'terms', ageRequired: false }),
  },
  {
    name: 'google-confirm-expired',
    when: 'google',
    see: 'Google로 다시 시작해 주세요',
    open: (page) =>
      openGoogleConfirm(page, {}, { '/google/signup': [410, '{"error":"SIGNUP_EXPIRED"}'] }),
  },
  {
    name: 'connect-code-start',
    when: 'login',
    see: '이메일로 한 번 더 확인할게요',
    open: (page) => openRefusedConsent(page, CONFIRM_NEEDED),
  },
  {
    name: 'connect-code-sent',
    when: 'login',
    see: /주소로 코드를 보냈어요/,
    open: (page) => requestConnectCode(page),
  },
  {
    name: 'connect-code-invalid',
    when: 'login',
    see: /코드가 맞지 않거나 더 이상 쓸 수 없어요/,
    open: async (page) => {
      await requestConnectCode(page, {
        '/email-code/confirm': [403, '{"error":"CODE_INVALID"}'],
      });
      await page.getByLabel('확인 코드 6자리').fill('123456');
      await page.getByRole('button', { name: '코드 확인하기' }).click();
    },
  },
  { name: 'consent-invalid', see: '연결 허용 요청', open: (page) => page.goto('/oauth/consent') },
  {
    name: 'consent-loading',
    when: 'login',
    see: /요청 정보를 불러오고 있어요/,
    open: async (page) => {
      await mockApi(page, { '/consent/token': 'hang' });
      await page.goto(`/login${ENTRY}`);
      await submitLogin(page);
      await expect(page).toHaveURL(/\/oauth\/consent$/);
    },
  },
  {
    name: 'consent-relogin',
    when: 'login',
    see: '다시 로그인해 주세요',
    open: (page) => openRefusedConsent(page, [403, '{"error":"RECENT_LOGIN_REQUIRED"}']),
  },
  {
    name: 'consent-restart',
    when: 'login',
    see: 'Claude에서 연결을 다시 시작해 주세요',
    open: (page) => openRefusedConsent(page, [409, '{"error":"CONNECT_RESTART_REQUIRED"}']),
  },
  {
    name: 'consent-request',
    when: 'login',
    see: '답변 절차와 점검표 가져오기',
    open: (page) => openConsent(page),
  },
  {
    name: 'consent-denied',
    when: 'login',
    see: /허용하지 않기로 했어요/,
    open: async (page) => {
      await openConsent(page);
      await page.getByRole('button', { name: '거부하기' }).click();
    },
  },
  {
    name: 'consent-failed',
    when: 'login',
    see: '허용 요청을 끝내지 못했어요',
    open: async (page) => {
      await openConsent(page, { '/consent/confirm': [500, '{"error":"GENERAL_FAILURE"}'] });
      await page.getByRole('button', { name: '허용하기' }).click();
    },
  },
  {
    name: 'consent-approved',
    when: 'login',
    see: /허용 확인을 마쳤어요/,
    open: async (page) => {
      // 실제로는 OAuth 서버로 이동한다. 204로 답해 이동 직전 화면을 남긴다.
      await page.route('https://oauth.devai.ranikunlabs.com/**', (route) =>
        route.fulfill({ status: 204 }),
      );
      const confirmed = `{"nonce":"${'n'.repeat(43)}","expiresAt":4102444800}`;
      await openConsent(page, { '/consent/confirm': [200, confirmed] });
      await page.getByRole('button', { name: '허용하기' }).click();
    },
  },
  {
    name: 'disconnect-login',
    when: 'open',
    see: '연결 해제를 계속하려면 로그인해 주세요.',
    open: (page) => openDisconnect(page, RETURN_HASH),
  },
  {
    name: 'disconnect-failed',
    when: 'open',
    see: /이메일 인증이 완료되지 않았습니다/,
    open: async (page) => {
      await mockApi(page, { '/session/login': [401, '{}'], '/session/refresh': [400, '{}'] });
      await openDisconnect(page, RETURN_HASH);
      await submitLogin(page);
    },
  },
  {
    name: 'disconnect-retry',
    when: 'open',
    see: /다시 시도할까요/,
    open: (page) => openDisconnect(page, '#retry'),
  },
  { name: 'invite', see: '초대 링크 확인', open: (page) => page.goto('/invite') },
  { name: 'invite-result', see: '다음에 할 일', open: (page) => page.goto('/beta/result') },
];

function shouldRun(when: Screen['when']) {
  if (when === 'closed') return !OPEN;
  if (when === 'google') return GOOGLE;
  if (when === 'login') return OPEN || LOGIN_ONLY;
  return when === undefined || OPEN;
}

// 제목·폼·주 버튼의 중심, 잘림, 누르는 크기, 글자와 입력칸 테두리 대비를 잰다.
type DOMRectJSON = { left: number; right: number; top: number; width: number; height: number };

function measure() {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgb = (css: string) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = css;
    canvas.fillRect(0, 0, 1, 1);
    return Array.from(canvas.getImageData(0, 0, 1, 1).data);
  };
  const luminance = (color: number[]) => {
    const [r, g, b] = color.slice(0, 3).map((value) => {
      const x = value / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: number[], b: number[]) => {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const backgroundOf = (from: Element | null) => {
    let color = [0, 0, 0, 0];
    for (let up = from; up && color[3] === 0; up = up.parentElement)
      color = rgb(getComputedStyle(up).backgroundColor);
    return color;
  };
  const width = document.documentElement.clientWidth;
  const frame = document.querySelector('.auth-frame')!;
  const heading = frame.querySelector('h1')!;
  const boxOf = (el: Element) => {
    const box = el.getBoundingClientRect();
    return { center: box.left + box.width / 2, width: box.width };
  };
  // 제목은 상자가 아니라 실제 글자의 가운데를 잰다.
  const range = document.createRange();
  range.selectNodeContents(heading);
  const title = range.getBoundingClientRect();
  // 허용·거부 행(.consent-choices)은 틀 폭을 쓰는 한 줄이다. 그 안의 두 버튼은 칸 폭을 따로 잰다.
  const column = Array.from(
    frame.querySelectorAll(
      'form, .beta-btn, .google-button, .beta-password, input.beta-input, .consent-choices',
    ),
  )
    .filter((el) => !el.closest('.beta-alert'))
    .filter((el) => !(el.classList.contains('beta-btn') && el.closest('.consent-choices')))
    .map((el) => ({ what: el.className || el.tagName, ...boxOf(el) }));
  const choicesRow = frame.querySelector('.consent-choices');
  const choices = choicesRow
    ? {
        row: choicesRow.getBoundingClientRect().toJSON(),
        buttons: Array.from(choicesRow.querySelectorAll('button')).map((el) =>
          el.getBoundingClientRect().toJSON(),
        ),
      }
    : null;

  const clipped: string[] = [];
  const low: string[] = [];
  const small: string[] = [];
  const area = Array.from(document.querySelectorAll<HTMLElement>('main *, footer *'));
  for (const el of area) {
    if (el.closest('.beta-sr-only, [hidden]')) continue;
    const own = Array.from(el.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '',
    );
    if (!own) continue;
    const label = el.textContent!.trim().slice(0, 40);
    const box = el.getBoundingClientRect();
    const inline = getComputedStyle(el).display === 'inline';
    if (box.left < -0.5 || box.right > width + 0.5) clipped.push(label);
    else if (!inline && el.scrollWidth > el.clientWidth + 1) clipped.push(label);
    // 누를 수 없는 버튼은 대비 기준의 예외다.
    if (el.closest(':disabled')) continue;
    const ratio = contrast(rgb(getComputedStyle(el).color), backgroundOf(el));
    if (ratio < 4.5) low.push(`${ratio.toFixed(2)} ${label}`);
  }
  for (const el of frame.querySelectorAll<HTMLElement>('input.beta-input:enabled')) {
    const border = rgb(getComputedStyle(el).borderTopColor);
    const ratio = contrast(border, backgroundOf(el.parentElement));
    if (ratio < 3) low.push(`${ratio.toFixed(2)} border ${el.id}`);
  }
  for (const el of area) {
    if (!el.matches('a, button, input') || el.closest('.beta-sr-only')) continue;
    // 확인란은 문장 전체(label)가 누르는 곳이다. 문장 속 글자 링크는 크기 기준의 예외다.
    const target = el.matches('[type=checkbox]') ? el.closest('label')! : el;
    if (getComputedStyle(target).display === 'inline') continue;
    const box = target.getBoundingClientRect();
    if (box.height < 43.5 || box.width < 43.5)
      small.push(`${Math.round(box.width)}x${Math.round(box.height)} ${el.textContent || el.id}`);
  }
  return {
    overflow: document.documentElement.scrollWidth - width,
    pageCenter: width / 2,
    frame: boxOf(frame),
    titleCenter: title.left + title.width / 2,
    titleSize: getComputedStyle(heading).fontSize,
    column,
    choices,
    clipped,
    low,
    small,
  };
}

for (const screen of SCREENS) {
  test(`${screen.name}: 폭·중앙축·대비·누르는 크기가 맞다`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-1024', '폭은 시험 안에서 바꾼다. 한 번만 돈다.');
    test.skip(!shouldRun(screen.when), '이 빌드에는 없는 화면이다.');
    await screen.open(page);
    await expect(page.locator('main').getByText(screen.see).first()).toBeVisible();
    const footer = page.locator('footer');
    await expect(footer).toContainText('support@ranikunlabs.com');
    const links = footer.getByRole('link');
    await expect(links).toHaveText(['개인정보 처리방침', '이용약관']);
    expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')))).toEqual([
      '/privacy',
      '/terms',
    ]);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const shots = screen.name.startsWith('signup') ? [360, 430, ...SHOT_WIDTHS] : SHOT_WIDTHS;
      if (SHOTS && shots.includes(width)) {
        const path = `${SHOTS}/${GOOGLE ? 'google-on-' : ''}${screen.name}-${width}.png`;
        await page.screenshot({ path, fullPage: true });
      }
      const result = await page.evaluate(measure);
      const at = `${screen.name} ${width}px`;
      expect.soft(result.overflow, at).toBe(0);
      expect.soft(result.clipped, at).toEqual([]);
      expect.soft(result.low, at).toEqual([]);
      expect.soft(result.small, at).toEqual([]);
      expect.soft(result.titleSize, at).toBe(width <= 720 ? '27px' : '34px');
      expect.soft(result.frame.width, at).toBe(Math.min(MAX_WIDTH, width - 40));
      const off = (value: number, target: number) => Math.abs(value - target) > 1;
      expect.soft(off(result.frame.center, result.pageCenter), `${at} 틀`).toBe(false);
      expect.soft(off(result.titleCenter, result.pageCenter), `${at} 제목`).toBe(false);
      const crooked = result.column.filter(
        (item) => off(item.center, result.pageCenter) || off(item.width, result.frame.width),
      );
      expect.soft(crooked, at).toEqual([]);
      if (result.choices) {
        const [a, d] = result.choices.buttons as DOMRectJSON[];
        const row = result.choices.row as DOMRectJSON;
        const inRow = (b: DOMRectJSON) =>
          b.left >= row.left - 0.5 && b.right <= row.right + 0.5 && b.top >= row.top - 0.5;
        expect.soft(Math.abs(a!.width - d!.width), `${at} 허용·거부 폭`).toBeLessThan(1);
        expect.soft(Math.abs(a!.height - d!.height), `${at} 허용·거부 높이`).toBeLessThan(1);
        expect.soft(Math.min(a!.height, d!.height), `${at} 누르는 높이`).toBeGreaterThanOrEqual(44);
        expect.soft(inRow(a!) && inRow(d!), `${at} 행 안`).toBe(true);
      }
    }
  });
}

test('첫 제출 전에는 어떤 입력 화면에도 오류가 없다', async ({ page }) => {
  // 가입이 닫힌 빌드의 가입 화면에는 입력칸이 없다.
  for (const path of ['/login', ...(OPEN ? ['/beta/signup'] : []), '/beta/verify-email']) {
    await page.goto(path);
    await expect(page.locator('main form input').first()).toBeEnabled();
    // 칸을 지나가기만 해도(입력 없이 초점 이동) 오류가 생기지 않는다.
    for (const input of await page.locator('main form input').all()) await input.focus();
    await expect(page.locator('main [role="alert"], main [aria-invalid="true"]')).toHaveCount(0);
  }
});

test('가입을 연 빌드는 Claude 웹만 쓸 수 있다고 모든 안내 화면에서 같게 말한다', async ({
  page,
}) => {
  test.skip(!OPEN, '가입이 열린 빌드에서만 돈다.');
  for (const [path, ready] of [
    ['/', 'Claude 웹에서 사용 가능, ChatGPT는 준비 중'],
    ['/guide', '세 기능은 Claude 웹에 연결하면 쓸 수 있어요.'],
    ['/beta/signup', '이메일과 비밀번호로 가입해요. 메일로 받은 인증번호를 입력하면 끝나요.'],
    ['/connect', '지금은 Claude 웹에서만 연결할 수 있어요.'],
  ]) {
    await page.goto(path);
    await expect(page.locator('main')).toContainText(ready);
    await expect(page.locator('main')).not.toContainText(
      /연결은 준비 중|출시 예정|아직 쓸 수 없어요|열릴 때|미검증|확인 안 됨|확인하고 있어요|준비하고 있/,
    );
    if (path === '/guide' || path === '/connect') {
      await expect(page.locator('main')).toContainText(
        'Claude Code·Codex·ChatGPT는 준비 중이에요.',
      );
    }
  }
});

test('회원가입은 화면 순서대로 초점이 이동한다', async ({ page }) => {
  test.skip(!OPEN, '가입이 열린 빌드에서만 돈다.');
  await page.goto('/beta/signup');
  const controls = page.locator('main a, main button, main input');
  await expect(page.locator('#signup-email')).toBeVisible();
  await expect(page.getByLabel('아이디', { exact: true })).toHaveCount(0);
  const order = await controls.evaluateAll((els) =>
    els.map((el) => el.id || el.getAttribute('aria-label') || el.textContent!.trim()),
  );
  expect(order).toEqual([
    ...(GOOGLE ? ['Google로 계속하기'] : []),
    'signup-email',
    'signup-password',
    '비밀번호 표시',
    'signup-password-confirm',
    '비밀번호 표시',
    '개인정보 처리방침 자세히 보기',
    'signup-age',
    'signup-terms',
    '이용약관',
    '가입하기',
    '로그인',
    '이메일 인증하기',
  ]);
  await controls.first().focus();
  for (let i = 1; i < order.length; i += 1) {
    await page.keyboard.press('Tab');
    await expect(controls.nth(i)).toBeFocused();
  }
});

// 브라우저 글자 크기를 2배로 키운 경우. 바닥글의 긴 메일 주소가 화면 밖으로 나가지 않아야 한다.
test('허용과 거부는 권한 수와 관계없이 같은 크기로 나란히 있고, 200%에서는 세로가 된다', async ({
  page,
}) => {
  test.skip(!OPEN && !LOGIN_ONLY, '로그인을 연 빌드에서만 확인한다');
  const open = (scopes: string) =>
    openConsent(page, {
      '/consent/token': [
        200,
        JSON.stringify({
          consentToken: 'synthetic-consent',
          expiresIn: 300,
          client: { name: 'Claude (claude.ai)', scopes },
        }),
      ],
    });
  const boxes = () =>
    Promise.all(
      ['허용하기', '거부하기'].map(async (name) => {
        const button = page.getByRole('button', { name, exact: true });
        return (await button.boundingBox())!;
      }),
    );
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  };

  // 권한 세 개와 한 개 모두 같은 시험을 돈다. 두 버튼은 같은 폭·높이, 누르는 높이 44px 이상, 순서는 허용 → 거부다.
  for (const scopes of ['documents:create documents:read mcp:read', 'mcp:read']) {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(scopes);
    for (const width of [320, 375, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      for (const zoom of ['100%', '200%']) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, zoom);
        const [allow, deny] = await boxes();
        const at = `${scopes} ${width}px ${zoom} ${JSON.stringify([allow, deny])}`;
        if (SHOTS) console.log(at);
        // 같은 크기. 100%는 나란히, 200%는 세로로 바뀐다(글자 크기에 따른 rem 자리 계산).
        expect(Math.abs(allow!.height - deny!.height), at).toBeLessThan(1);
        expect(Math.abs(allow!.width - deny!.width), at).toBeLessThan(1);
        expect(Math.min(allow!.height, deny!.height), at).toBeGreaterThanOrEqual(44);
        if (zoom === '100%') {
          // 나란히: 허용이 왼쪽, 같은 줄.
          expect(Math.abs(allow!.y - deny!.y), at).toBeLessThan(1);
          expect(allow!.x + allow!.width, at).toBeLessThanOrEqual(deny!.x);
        } else {
          // 세로: 허용이 위, 거부가 아래.
          expect(deny!.y, at).toBeGreaterThanOrEqual(allow!.y + allow!.height);
        }
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(over, at).toBeLessThanOrEqual(0);
        if (zoom === '100%' && width !== 320 && scopes.includes(' '))
          await shot(`consent-three-${width}`);
        if (zoom === '200%' && scopes.includes(' ')) await shot(`check-three-${width}-200`);
        if (zoom === '100%' && width === 375 && !scopes.includes(' '))
          await shot('consent-one-375');
      }
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
  }
});

test('키보드 초점이 와도 버튼 모서리는 그대로다', async ({ page }) => {
  test.skip(!OPEN && !LOGIN_ONLY, '로그인을 연 빌드에서만 확인한다');
  const radius = (name: string) =>
    page
      .getByRole('button', { name, exact: true })
      .evaluate((el) => getComputedStyle(el).borderRadius);
  const focusVia = async (name: string) => {
    const button = page.getByRole('button', { name, exact: true });
    await button.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    return button;
  };
  await openConsent(page, {
    '/consent/token': [
      200,
      JSON.stringify({
        consentToken: 'synthetic-consent',
        expiresIn: 300,
        client: { name: 'Claude (claude.ai)', scopes: 'documents:create documents:read mcp:read' },
      }),
    ],
  });
  for (const name of ['허용하기', '거부하기']) {
    const before = await radius(name);
    const button = await focusVia(name);
    const after = await radius(name);
    expect(after, name).toBe(before);
    if (SHOTS) await button.screenshot({ path: `${SHOTS}/focus-${name}.png` });
    if (SHOTS) console.log(`focus ${name} radius ${before}`);
  }
  // 일반 버튼 화면(로그인)도 같다.
  await page.goto(`/login${ENTRY}`);
  const before = await radius('로그인');
  const login = await focusVia('로그인');
  expect(await radius('로그인'), '로그인').toBe(before);
  if (SHOTS) await login.screenshot({ path: `${SHOTS}/focus-login.png` });
  if (SHOTS) console.log(`focus 로그인 radius ${before}`);
  // Google로 계속하기(링크)도 같다. Google 버튼을 켠 시험 빌드에서만 있다.
  if (GOOGLE) {
    const google = page.getByRole('link', { name: 'Google로 계속하기', exact: true });
    await expect(google).toBeVisible();
    const googleRadius = () => google.evaluate((el) => getComputedStyle(el).borderRadius);
    const beforeGoogle = await googleRadius();
    await google.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(google).toBeFocused();
    expect(await googleRadius(), 'Google로 계속하기').toBe(beforeGoogle);
    if (SHOTS) console.log(`focus Google radius ${beforeGoogle}`);
  }
});

test('사용 가이드·연결 화면의 절 제목도 글자 200%에서 2배가 되고 넘치지 않는다', async ({
  page,
}) => {
  const cases: [string, string][] = [
    ['/guide', '#start-h'],
    ['/connect', '#add-title'],
  ];
  for (const [path, selector] of cases) {
    await page.goto(path);
    await expect(page.locator(selector)).toBeVisible();
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      const size = () =>
        page.evaluate(
          (sel) => parseFloat(getComputedStyle(document.querySelector(sel)!).fontSize),
          selector,
        );
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
      const normal = await size();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const large = await size();
      expect(Math.abs(large / normal - 2), `${path} ${width}px ${normal} -> ${large}`).toBeLessThan(
        0.05,
      );
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${path} ${width}px 200% 가로 넘침`).toBeLessThanOrEqual(0);
    }
  }
});

test('글자를 200%로 키우면 동의 화면의 글자도 2배가 되고 넘치지 않는다', async ({ page }) => {
  test.skip(!OPEN && !LOGIN_ONLY, '로그인을 연 빌드에서만 확인한다');
  await openConsent(page, {
    '/consent/token': [
      200,
      JSON.stringify({
        consentToken: 'synthetic-consent',
        expiresIn: 300,
        client: { name: 'Claude (claude.ai)', scopes: 'documents:create documents:read mcp:read' },
      }),
    ],
  });
  const sizes = () =>
    page.evaluate(() => {
      const pick = (selector: string) => {
        const el = document.querySelector(selector);
        return el ? parseFloat(getComputedStyle(el).fontSize) : NaN;
      };
      return {
        title: pick('h1.beta-h2'),
        scopeHead: pick('.consent-scope h2'),
        app: pick('.consent-app dd'),
        note: pick('#consent-period'),
        limit: pick('.consent-limits p'),
      };
    });
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
    const normal = await sizes();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const large = await sizes();
    for (const key of Object.keys(normal) as (keyof typeof normal)[]) {
      const ratio = large[key] / normal[key];
      expect(Math.abs(ratio - 2), `${width}px ${key} ${normal[key]} -> ${large[key]}`).toBeLessThan(
        0.05,
      );
    }
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `${width}px 200% 가로 넘침`).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: '허용하기', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '거부하기', exact: true })).toBeVisible();
  }

  // 확인 전 상태(요청 정보 없이 연 화면): 안내 상자·범위 제목·링크도 같이 커져야 한다. 허용은 계속 꺼져 있다.
  await page.goto('/oauth/consent');
  await expect(page.getByRole('heading', { level: 1, name: '연결 허용 요청' })).toBeVisible();
  const unverified = () =>
    page.evaluate(() => {
      const pick = (selector: string) => {
        const el = document.querySelector(selector);
        return el ? parseFloat(getComputedStyle(el).fontSize) : NaN;
      };
      return {
        scopeTitle: pick('.beta-h3'),
        alert: pick('.beta-alert'),
        link: pick('.auth-center .beta-link'),
      };
    });
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
    const normal = await unverified();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const large = await unverified();
    for (const key of Object.keys(normal) as (keyof typeof normal)[]) {
      expect(
        Math.abs(large[key] / normal[key] - 2),
        `확인 전 ${width}px ${key} ${normal[key]} -> ${large[key]}`,
      ).toBeLessThan(0.05);
    }
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `확인 전 ${width}px 200% 가로 넘침`).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: /허용하기/ })).toBeDisabled();
  }
});

test('글자를 200%로 키워도 바닥글이 넘치지 않는다', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/login', '/beta/signup', '/connect']) {
      await page.goto(path);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const outside = await page.locator('footer *').evaluateAll(
        (els) =>
          els.filter((el) => {
            const box = el.getBoundingClientRect();
            return box.left < -0.5 || box.right > document.documentElement.clientWidth + 0.5;
          }).length,
      );
      expect(outside, `${path} ${width}px`).toBe(0);
    }
  }
});

// 글자를 키우는 두 가지 방법. 'browser'는 브라우저 기본 글자 크기, 'text'는 휴대폰의 글자 크기처럼 화면의 모든 글자를 키운다.
async function enlargeText(page: Page, mode: 'none' | 'browser' | 'text') {
  if (mode === 'browser')
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  if (mode === 'text')
    await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll<HTMLElement>('body, body *'));
      const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
      all.forEach((el, i) => el.style.setProperty('font-size', `${sizes[i] * 2}px`, 'important'));
    });
}

for (const mode of ['none', 'browser', 'text'] as const) {
  test(`머리글의 이름과 메뉴가 겹치거나 잘리지 않는다 (글자 확대: ${mode})`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-1024', '폭은 시험 안에서 바꾼다. 한 번만 돈다.');
    for (const path of ['/', '/login', '/beta/signup', '/beta/verify-email', '/oauth/consent']) {
      for (const width of [320, 360, 390, 430]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await enlargeText(page, mode);
        const problems = await page.evaluate(() => {
          const found: string[] = [];
          const screenWidth = document.documentElement.clientWidth;
          if (document.documentElement.scrollWidth > screenWidth) found.push('가로 넘침');
          const items = Array.from(document.querySelectorAll('header nav > *'))
            .filter((el) => el.getClientRects().length > 0)
            .map((el) => {
              // 상자가 줄어도 글자는 밖으로 나올 수 있어 실제 글자 영역과 합쳐 잰다.
              const text = document.createRange();
              text.selectNodeContents(el);
              const [box, ink] = [el.getBoundingClientRect(), text.getBoundingClientRect()];
              return {
                name: el.textContent!.trim(),
                left: Math.min(box.left, ink.left),
                right: Math.max(box.right, ink.right),
                top: Math.min(box.top, ink.top),
                bottom: Math.max(box.bottom, ink.bottom),
              };
            });
          const title = document.querySelector('h1')!.getBoundingClientRect();
          items.forEach((one, i) => {
            if (one.left < -0.5 || one.right > screenWidth + 0.5) found.push(`잘림 ${one.name}`);
            if (one.bottom > title.top + 0.5) found.push(`제목과 겹침 ${one.name}`);
            for (const other of items.slice(i + 1)) {
              const x = Math.min(one.right, other.right) - Math.max(one.left, other.left);
              const y = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
              if (x > 0.5 && y > 0.5) found.push(`겹침 ${one.name} / ${other.name}`);
            }
          });
          // 로그인 화면 헤더에는 로그인 버튼이 없어 항목이 3개(로고·가이드·AI 연결)다.
          const need = location.pathname.startsWith('/login') ? 3 : 4;
          if (items.length < need) found.push('메뉴가 숨음');
          return found;
        });
        expect.soft(problems, `${path} ${width}px`).toEqual([]);
      }
    }
  });
}

test('가입 전 안내는 확인란 문구와 같은 크기의 본문 글자이고, 크게 키워도 잘리지 않는다', async ({
  page,
}) => {
  test.skip(!OPEN, '가입이 열린 빌드에서만 돈다.');
  for (const mode of ['none', 'browser', 'text'] as const) {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/beta/signup');
      const items = page.locator('.signup-notice li');
      await expect(items).toHaveCount(4);
      if (mode === 'none') {
        const look = (selector: string) =>
          page.locator(selector).evaluateAll((els) =>
            els.map((el) => {
              const style = getComputedStyle(el);
              return `${style.fontSize} ${style.color}`;
            }),
          );
        const [check] = await look('label[for="signup-age"]');
        expect(await look('.signup-notice li')).toEqual([check, check, check, check]);
        expect((await look('#signup-email-hint'))[0]).not.toBe(check);
      }
      await enlargeText(page, mode);
      const outside = await page
        .locator('.signup-notice *, .signup-check, .signup-check *')
        .evaluateAll((els) =>
          els
            .filter((el) => {
              const box = el.getBoundingClientRect();
              const inline = getComputedStyle(el).display === 'inline';
              return (
                box.left < -0.5 ||
                box.right > document.documentElement.clientWidth + 0.5 ||
                (!inline && el.scrollWidth > el.clientWidth + 1)
              );
            })
            .map((el) => el.textContent),
        );
      expect(outside, `${mode} ${width}px`).toEqual([]);
    }
  }
});

test('가입 화면과 바닥글의 처리방침·이용약관 링크가 실제 문서를 연다', async ({
  page,
  context,
}) => {
  test.skip(!OPEN, '가입이 열린 빌드에서만 돈다.');
  const documents = [
    ['개인정보 처리방침 자세히 보기', '개인정보 처리방침', '개인정보 처리방침'],
    ['이용약관', '이용약관', '이용약관'],
  ];
  for (const [inForm, inFooter, title] of documents) {
    await page.goto('/beta/signup');
    const opened = context.waitForEvent('page');
    await page.locator('main').getByRole('link', { name: inForm, exact: true }).click();
    const tab = await opened;
    await expect(tab.getByRole('heading', { level: 1 })).toContainText(title);
    await tab.close();
    await page.locator('footer').getByRole('link', { name: inFooter, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
  }
});

test('Google 버튼과 구분선은 켠 빌드에서만 함께 보인다', async ({ page }) => {
  for (const path of ['/login', '/beta/signup']) {
    await page.goto(path);
    // 가입이 닫힌 빌드의 가입 화면은 입력칸 없이 준비 중만 알린다.
    if (path === '/beta/signup' && !OPEN)
      await expect(page.getByText(/가입은 준비 중이에요/)).toBeVisible();
    else await expect(page.locator('main form input').first()).toBeEnabled();
    const google = page.getByRole('link', { name: 'Google로 계속하기' });
    await expect(google).toHaveCount(GOOGLE ? 1 : 0);
    await expect(page.locator('main .auth-or')).toHaveCount(GOOGLE ? 1 : 0);
    if (!GOOGLE) continue;
    await expect(google).toHaveAttribute('href', `${API}/api/v1/auth/dev-ai/google/start`);
    // 로고가 실제로 뜨고 비율이 늘어나지 않는다.
    const logo = await google
      .locator('img')
      .evaluate((el: HTMLImageElement) => [el.naturalWidth, el.width, el.height]);
    expect(logo).toEqual([80, 20, 20]);
  }
});
