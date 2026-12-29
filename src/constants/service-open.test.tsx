// RPL-673: 기본 기능(가입, 비밀번호 재설정, Google, 연결 해제)은 승인된 API 주소 하나로 함께 열리고 함께 닫힌다. 모든 값은 합성이다.
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

// 예전에 쓰던 변수. 지금은 읽지 않지만 Cloudflare 설정에 남아 있을 수 있다.
const REMOVED = [
  'VITE_DEVAI_EMAIL_SIGNUP_ENABLED',
  'VITE_DEVAI_SIGNUP_OPEN',
  'VITE_DEVAI_PASSWORD_RESET_ENABLED',
  'VITE_DEVAI_GOOGLE_LOGIN_ENABLED',
  'VITE_DEVAI_GOOGLE_BUTTON_ENABLED',
  'VITE_DEVAI_DISCONNECT_ENABLED',
];
const VALUES = [undefined, '', 'false', 'true', 'TRUE', '1'];
const BAD_ORIGINS = [
  undefined,
  '',
  'https://other.example.test',
  `${APPROVED_BETA_API_ORIGIN}/`,
  'http://api.devai.ranikunlabs.com',
];
const PATHS = ['/', '/guide', '/connect', '/login', '/beta/signup', '/password-reset'];

function setEnv(origin: string | undefined, old?: string) {
  vi.resetModules();
  vi.stubEnv('VITE_BETA_API_ORIGIN', origin);
  for (const name of REMOVED) vi.stubEnv(name, old);
}
async function readState() {
  const { SERVICE_OPEN } = await import('@/constants/service-open');
  const { googleLoginAvailable, buildGoogleStartHref } =
    await import('@/lib/beta-api/google-login');
  const { DISCONNECT_CONFIG, isDisconnectReady } =
    await import('@/lib/beta-api/disconnect-handoff');
  const { googleDisconnectAvailable } = await import('@/lib/beta-api/google-disconnect');
  return {
    service: SERVICE_OPEN,
    google: googleLoginAvailable(),
    googleStart: buildGoogleStartHref({ kind: 'none' }) !== null,
    disconnect: isDisconnectReady(DISCONNECT_CONFIG),
    googleDisconnect: googleDisconnectAvailable(),
  };
}
const all = (open: boolean) => ({
  service: open,
  google: open,
  googleStart: open,
  disconnect: open,
  googleDisconnect: open,
});
async function app() {
  const { AppRouter } = await import('@/app/AppRouter');
  return (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
      </MemoryRouter>,
    );
}
const signupLinks = () => document.querySelectorAll('a[href^="/beta/signup"]');

describe('기본 기능의 열림 규칙', () => {
  const fetchSpy = vi.fn();
  beforeEach(() => {
    fetchSpy.mockReset().mockResolvedValue(new Response('{}', { status: 400 }));
    vi.stubGlobal('fetch', fetchSpy);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.doUnmock('@/constants/devai-auth-flag');
    vi.resetModules();
  });

  it.each(VALUES)('승인된 주소가 있으면 예전 변수가 모두 %j여도 전부 함께 열린다', async (old) => {
    setEnv(APPROVED_BETA_API_ORIGIN, old);
    expect(await readState()).toEqual(all(true));
  });

  it.each(BAD_ORIGINS)(
    '주소가 %j이면 예전 변수가 모두 true여도 전부 함께 닫힌다',
    async (origin) => {
      setEnv(origin, 'true');
      expect(await readState()).toEqual(all(false));
    },
  );

  it('예전 변수가 하나씩만 남아 있어도 Google과 연결 해제가 갈라지지 않는다', async () => {
    for (const name of REMOVED)
      for (const value of ['true', 'false']) {
        setEnv(APPROVED_BETA_API_ORIGIN);
        vi.stubEnv(name, value);
        expect(await readState(), `${name}=${value}`).toEqual(all(true));
      }
  });

  it('Dev AI 인증이 꺼진 빌드는 주소가 맞아도 전부 닫힌다', async () => {
    setEnv(APPROVED_BETA_API_ORIGIN, 'true');
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));
    expect(await readState()).toEqual(all(false));
  });

  it('승인된 주소만 넣은 빌드의 화면에 모든 기능이 나오고, 예전 변수가 false여도 같다', async () => {
    const seen: string[][] = [];
    for (const old of [undefined, 'false']) {
      setEnv(APPROVED_BETA_API_ORIGIN, old);
      const open = await app();
      seen.push(PATHS.map((path) => (open(path), document.body.innerHTML)));
      cleanup();
    }
    // 매번 새로 만드는 id(useId)만 다를 수 있어 지우고 견준다.
    const plain = (html: string) => html.replace(/_r_\w+_/g, '');
    expect(seen[1].map(plain)).toEqual(seen[0].map(plain));

    const open = await app();
    open('/beta/signup');
    expect(screen.getByRole('button', { name: '가입하기' })).toBeEnabled();
    expect(screen.queryByLabelText('아이디')).toBeNull();
    expect(screen.getByRole('link', { name: 'Google로 계속하기' })).toBeVisible();
    cleanup();
    open('/login');
    expect(screen.getByRole('link', { name: '비밀번호를 잊으셨나요?' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Google로 계속하기' })).toBeVisible();
    cleanup();
    open('/password-reset');
    expect(screen.getByRole('button', { name: '재설정 코드 받기' })).toBeEnabled();
    cleanup();
    open('/connect');
    expect(screen.getByRole('button', { name: '연결 해제 시작' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Google로 로그인하고 연결 끊기' })).toBeVisible();
    cleanup();
    open('/');
    expect(signupLinks()).toHaveLength(2);
  });

  it('승인된 주소가 없는 빌드는 준비 중만 알리고 아무 요청도 보내지 않는다', async () => {
    setEnv(undefined, 'true');
    const open = await app();
    for (const path of PATHS) {
      open(path);
      expect(signupLinks(), path).toHaveLength(0);
      expect(document.querySelector('a[href*="google/start"]'), path).toBeNull();
      cleanup();
    }
    open('/beta/signup');
    expect(screen.getByText(/가입은 준비 중이에요/)).toBeVisible();
    expect(document.querySelector('main form, main input, main button')).toBeNull();
    cleanup();
    open('/login');
    expect(screen.getAllByText('가입 준비 중')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '로그인 준비 중' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: '비밀번호를 잊으셨나요?' })).toBeNull();
    cleanup();
    open('/password-reset');
    expect(screen.getByText(/비밀번호 재설정은 준비 중이에요/)).toBeVisible();
    cleanup();
    open('/connect');
    expect(document.querySelector('.look-top')).toHaveTextContent('가입과 로그인은 준비 중이에요.');
    const section = document.querySelector<HTMLElement>('#disconnect')!;
    expect(section.querySelector('button')).toBeNull();
    expect(
      section.querySelector('a[href="https://claude.ai/customize/connectors"]'),
    ).not.toBeNull();
    expect(section).toHaveTextContent('Dev AI 권한을 직접 끊는 기능은 준비 중이에요.');
    expect(section).toHaveTextContent('support@ranikunlabs.com');
    cleanup();
    for (const path of ['/login/google/complete', '/login/google/confirm?result=signup_confirm']) {
      open(path);
      expect(screen.getByText(/Google 로그인은 아직 열리지 않았어요/), path).toBeVisible();
      cleanup();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
