// 요청 과다(429) 안내: 모든 인증 화면이 같은 문구를 쓴다. 실제 클라이언트를 쓰고 fetch만 가짜다. 모든 값은 합성이다.
vi.mock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));
vi.mock('@/lib/beta-api/google-login', () => ({
  googleLoginAvailable: () => true,
  buildGoogleStartHref: () => 'https://api.example.test/google/start',
}));
vi.mock('@/lib/devai-auth', async () => {
  const { createDevAiAuthClient } = await import('@/lib/devai-auth/client');
  const { APPROVED_BETA_API_ORIGIN } = await import('@/lib/beta-api/origin');
  const { DEVAI_AUTH_PATHS } = await import('@/constants/devai-auth');
  return {
    devAiAuth: createDevAiAuthClient({
      origin: APPROVED_BETA_API_ORIGIN,
      enabled: true,
      signupOpen: true,
      passwordResetOpen: true,
      googleOpen: true,
      paths: DEVAI_AUTH_PATHS,
    }),
  };
});
vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>()),
  DISCONNECT_CONFIG: {
    enabled: true,
    clientId: 'client-dev-ai',
    oauthHost: 'https://oauth.example.test',
    startPath: '/disconnect/start',
    consumePath: '/disconnect/consume',
    handoffOrigin: 'https://api.devai.ranikunlabs.com',
  },
}));

import { forgetLegalCurrent } from '@/lib/legal-current-state';
import { webSha256 } from '@/lib/legal-current';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';

import { readRetryAfter, rateLimitedText } from '@/lib/beta-api/rate-limit';
import { DisconnectReturnPage } from '@/pages/beta/DisconnectReturnPage';
import { EmailOnlySignupForm } from '@/pages/beta/EmailOnlySignupPage';
import { EmailVerificationPage } from '@/pages/beta/EmailVerificationPage';
import { GoogleSignupConfirmPage } from '@/pages/beta/GoogleSignupConfirmPage';
import { LoginPage } from '@/pages/beta/LoginPage';
import { PasswordResetPage } from '@/pages/beta/PasswordResetPage';

const limited = (value?: string) =>
  new Response('{"error":"RATE_LIMITED"}', {
    status: 429,
    headers: value === undefined ? {} : { 'Retry-After': value },
  });
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const LEGAL_OK = {
  serverTime: '2026-12-30T08:00:00Z',
  terms: {
    version: '1.0',
    effectiveAt: '2026-01-01T00:00:00Z',
    sha256: webSha256('terms', '1.0') ?? '',
    reagree: false,
  },
  privacy: {
    version: '1.1',
    effectiveAt: '2026-01-01T00:00:00Z',
    sha256: webSha256('privacy', '1.1') ?? '',
  },
  upcoming: [],
};

const VIEW = {
  kind: 'signup',
  maskedEmail: 'a***@example.test',
  termsVersion: '1.0',
  ageRequired: true,
  expiresIn: 600,
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const checkAll = () => screen.getAllByRole('checkbox').forEach((box) => fireEvent.click(box));

interface Case {
  page: ReactElement;
  path: string;
  state?: unknown;
  // 429 앞에 정상으로 답할 응답.
  before?: () => Response[];
  act: () => void | Promise<unknown>;
}
const login = () => {
  type('이메일', 'synthetic01');
  type('비밀번호', 'synthetic-pw-123');
  fireEvent.submit(screen.getByLabelText('이메일').closest('form')!);
};
const VERIFY = {
  page: <EmailVerificationPage submitTarget="synthetic" />,
  path: '/beta/verify-email',
  state: { loginId: 'synthetic01' },
};
const GOOGLE = {
  page: <GoogleSignupConfirmPage />,
  path: '/login/google/confirm?result=signup_confirm',
};
const CASES: Record<string, Case> = {
  로그인: {
    page: <LoginPage />,
    path: '/login',
    // 화면을 열 때 남은 로그인을 한 번 확인한다.
    before: () => [new Response('{}', { status: 400 })],
    act: login,
  },
  '연결 해제 로그인': { page: <DisconnectReturnPage />, path: '/oauth/disconnect', act: login },
  가입: {
    page: <EmailOnlySignupForm />,
    path: '/beta/signup',
    // 가입 화면은 먼저 서버의 현재 버전을 받는다(RPL-393). 그 조회는 fetch 대기열이 아니라 아래 spy가 준다.
    before: () => [],
    act: async () => {
      // 서버 버전 조회가 끝난 뒤에 입력한다(화면은 조회 전 가입을 막는다).
      await new Promise((resolve) => setTimeout(resolve, 0));
      type('이메일', 'synthetic01@example.test');
      type('비밀번호', 'synthetic-pw-123');
      type('비밀번호 확인', 'synthetic-pw-123');
      checkAll();
      press('가입하기');
    },
  },
  '인증번호 확인': {
    ...VERIFY,
    act: () => {
      const code = screen.getByLabelText('인증번호 6자리');
      fireEvent.change(code, { target: { value: '123456' } });
      fireEvent.submit(code.closest('form')!);
    },
  },
  '인증번호 재발송': { ...VERIFY, act: () => void press(/다시|재발송|받기/) },
  '재설정 코드 요청': {
    page: <PasswordResetPage />,
    path: '/password-reset',
    act: () => {
      type('이메일', 'synthetic01@example.test');
      press('재설정 코드 받기');
    },
  },
  '재설정 확인': {
    page: <PasswordResetPage />,
    path: '/password-reset',
    before: () => [json({})],
    act: async () => {
      type('이메일', 'synthetic01@example.test');
      press('재설정 코드 받기');
      await screen.findByLabelText('재설정 코드 6자리');
      type('재설정 코드 6자리', '123456');
      type('새 비밀번호', 'synthetic-new-123');
      type('새 비밀번호 확인', 'synthetic-new-123');
      press('비밀번호 바꾸기');
    },
  },
  'Google 확인 불러오기': { ...GOOGLE, act: () => {} },
  'Google 확인 제출': {
    ...GOOGLE,
    before: () => [json(VIEW)],
    act: async () => {
      await screen.findByRole('button', { name: '가입하기' });
      checkAll();
      press('가입하기');
    },
  },
};

beforeEach(() => {
  forgetLegalCurrent();
  window.sessionStorage.setItem(
    'omai.disconnect.session',
    JSON.stringify({ disconnectKey: 'key-1', startedAt: Math.floor(Date.now() / 1000) }),
  );
  window.history.replaceState(
    null,
    '',
    `/oauth/disconnect#interactionUid=uid-1&bindingHash=${'a'.repeat(64)}`,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe.each(Object.entries(CASES))('%s: 429 안내', (_name, test) => {
  it.each([
    ['61', '약 2분 뒤'],
    [undefined, '잠시 뒤'],
    ['Wed, 01 Jan 2030 00:00:00 GMT', '잠시 뒤'],
  ])('Retry-After %s이면 "%s"', async (value, when) => {
    const queue = test.before?.() ?? [];
    const expectedCalls = queue.length + 1;
    // 서버의 현재 약관 조회(RPL-393)는 가입 화면이 먼저 부르는 요청이라 대기열과 따로 정상 응답을 준다.
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes('/legal/current') ? json(LEGAL_OK) : (queue.shift() ?? limited(value)),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const [pathname, search = ''] = test.path.split('?');
    render(
      <MemoryRouter
        initialEntries={[{ pathname, search: search && `?${search}`, state: test.state }]}
      >
        {test.page}
      </MemoryRouter>,
    );
    await test.act();
    const text = `요청이 많아 잠시 제한됐어요. ${when} 다시 시도해 주세요. 학교나 회사처럼 같은 인터넷을 쓰는 다른 사람의 요청도 함께 세요.`;
    await waitFor(() => expect(document.body).toHaveTextContent(text));
    // 저절로 다시 보내지 않는다.
    // 조회 요청은 세지 않는다. 자동 재전송이 없다는 것만 본다.
    const sent = fetchSpy.mock.calls.filter(([input]) => !String(input).includes('/legal/current'));
    expect(sent).toHaveLength(expectedCalls);
  });
});

describe('Retry-After 읽기', () => {
  it.each([
    ['1', '약 1분 뒤'],
    ['60', '약 1분 뒤'],
    ['61', '약 2분 뒤'],
    ['900', '약 15분 뒤'],
    ['86400', '약 1440분 뒤'],
    ['86401', '잠시 뒤'],
    ['0', '잠시 뒤'],
    ['-5', '잠시 뒤'],
    ['1.5', '잠시 뒤'],
    ['', '잠시 뒤'],
    [undefined, '잠시 뒤'],
  ])('%s -> %s', (value, when) => {
    expect(rateLimitedText(readRetryAfter(limited(value)).retryAfter)).toContain(when);
  });
});
