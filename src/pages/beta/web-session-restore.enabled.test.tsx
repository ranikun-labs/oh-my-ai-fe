// RPL-446: 로그인이 남아 있을 때 홈·연결·가이드 등 직접 진입에서 복원하는지, 복원 중·실패·로그아웃 상태를 구분하는지 본다.
// 실제 클라이언트를 쓰고 fetch만 가짜다. 모든 값은 합성이다.
vi.mock('@/lib/devai-auth', async () => {
  const { createDevAiAuthClient } = await import('@/lib/devai-auth/client');
  const { APPROVED_BETA_API_ORIGIN } = await import('@/lib/beta-api/origin');
  const { DEVAI_AUTH_PATHS } = await import('@/constants/devai-auth');
  return {
    devAiConsentTargets: { confirmUrl: null, tokenUrl: null },
    devAiAuth: createDevAiAuthClient({
      origin: APPROVED_BETA_API_ORIGIN,
      enabled: true,
      googleOpen: true,
      paths: DEVAI_AUTH_PATHS,
    }),
  };
});
vi.mock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));
vi.mock('@/lib/beta-api/google-login', () => ({
  googleLoginAvailable: () => true,
  buildGoogleStartHref: () => 'https://api.example.test/google/start',
}));

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { logOut, restoreQuietly } from '@/lib/beta-api/signed-in';
import { devAiAuth } from '@/lib/devai-auth';

type Reply = () => Response | Promise<Response>;
const reply =
  (status: number, body: unknown = {}): Reply =>
  () =>
    new Response(JSON.stringify(body), { status });
const SIGNED_IN = reply(200, { accessToken: 'synthetic-access' });
const NETWORK = () => Promise.reject(new TypeError('synthetic'));

let replies: Record<string, Reply>;
let calls: string[];

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));
async function open(path: string) {
  await act(async () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={[path]}>
          <AppRouter />
        </MemoryRouter>
      </StrictMode>,
    );
  });
  await settle();
}
const menu = () =>
  screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('a[href="/login"]')
    ?.textContent ?? null;
const navLink = (name: string) => screen.getByRole('link', { name });
const retryButton = () => screen.queryByRole('button', { name: '다시 시도' });
// 메뉴 안의 상태 알림만 본다. 화면 본문에도 role=status가 있을 수 있다.
const menuNav = () => screen.getByRole('navigation', { name: '주요 메뉴' });
const menuStatus = () => within(menuNav()).queryByRole('status');
const menuStatusRequired = () => within(menuNav()).getByRole('status');
// 응답을 붙잡아 둔다. 돌려준 함수를 부르면 내려보낸다.
function hold(path: string) {
  let release: (response: Response) => void = () => {};
  replies[path] = () => new Promise<Response>((resolve) => (release = resolve));
  return async (status: number, body: unknown = {}) => {
    release(new Response(JSON.stringify(body), { status }));
    await settle();
  };
}

beforeEach(() => {
  calls = [];
  replies = {
    login: SIGNED_IN,
    refresh: reply(400, { error: 'invalid_grant' }),
    logout: reply(200, { status: 'refresh_session_closed' }),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = url.split('/').pop() ?? '';
      calls.push(path);
      return replies[path]?.() ?? new Response('{}', { status: 404 });
    }),
  );
});
afterEach(async () => {
  cleanup();
  replies.logout = reply(200);
  // 실패한 로그아웃이 남긴 표식을 지운다(성공한 로그아웃은 표식을 남기지 않는다).
  await logOut();
  await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
  // 화면 밖의 직접 로그인도 이 탭이 본 로그인으로 친다(로그아웃 표식을 지운다). 화면이 떠 있을 때는 화면 이동이 같은 확인을 한다.
  await restoreQuietly();
  await devAiAuth.logout();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('허용 화면 직접 진입 복원', () => {
  it.each(['/', '/connect', '/guide', '/privacy', '/terms'])(
    '%s를 직접 열면 남은 로그인을 한 번만 확인해 로그인된 화면을 보인다',
    async (path) => {
      replies.refresh = SIGNED_IN;
      await open(path);
      expect(calls).toEqual(['refresh']);
      expect(menu()).toBe('내 계정');
      expect(screen.queryByText('확인 중')).toBeNull();
    },
  );

  it.each(['/beta/signup', '/password-reset', '/oauth/consent'])(
    '복원하지 않는 화면 %s은 갱신 요청을 보내지 않는다',
    async (path) => {
      replies.refresh = SIGNED_IN;
      await open(path);
      expect(calls).not.toContain('refresh');
    },
  );

  it('허용 화면으로 처음 옮겨 가면 그때 한 번 확인하고, 화면 안 이동에서는 다시 묻지 않는다', async () => {
    replies.refresh = SIGNED_IN;
    await open('/beta/signup');
    expect(calls).toEqual([]);
    fireEvent.click(navLink('사용 가이드'));
    await settle();
    expect(calls).toEqual(['refresh']);
    fireEvent.click(navLink('AI 연결'));
    await settle();
    expect(calls).toEqual(['refresh']);
    expect(menu()).toBe('내 계정');
  });
});

describe('복원 상태 구분', () => {
  it('확인하는 동안에는 로그인으로 단정하지 않는다', async () => {
    const release = hold('refresh');
    await open('/guide');
    expect(menu()).toBeNull();
    expect(screen.getByText('확인 중')).toBeVisible();
    await release(200, { accessToken: 'synthetic-access' });
    expect(menu()).toBe('내 계정');
    expect(screen.queryByText('확인 중')).toBeNull();
  });

  it.each([
    ['인증 거부 400', reply(400)],
    ['401', reply(401)],
    ['403', reply(403)],
  ])(
    '서버가 인증을 거부하면(%s) 로그아웃 상태로 보고 안내를 붙이지 않는다',
    async (_name, refresh) => {
      replies.refresh = refresh;
      await open('/guide');
      expect(menu()).toBe('로그인');
      expect(retryButton()).toBeNull();
      expect(menuStatus()).toBeNull();
      expect(calls).toEqual(['refresh']);
    },
  );

  it.each([
    ['네트워크 오류', NETWORK],
    ['시간 초과', () => Promise.reject(new DOMException('timeout', 'TimeoutError'))],
    ['503', reply(503)],
    ['429', reply(429)],
  ])('확인하지 못하면(%s) 확인 실패로 보이고 다시 시도할 수 있다', async (_name, refresh) => {
    replies.refresh = refresh;
    await open('/guide');
    expect(menuStatusRequired()).toHaveTextContent('로그인 상태를 확인하지 못했어요');
    expect(retryButton()).toBeEnabled();
    // 확인 실패는 로그아웃으로 단정하지 않는다. 메뉴 문구는 실패 안내와 함께 둔다.
    expect(calls).toEqual(['refresh']);
    replies.refresh = SIGNED_IN;
    fireEvent.click(retryButton()!);
    await settle();
    expect(calls).toEqual(['refresh', 'refresh']);
    expect(menu()).toBe('내 계정');
    expect(menuStatus()).toBeNull();
  });
});

describe('로그아웃 이후 복원 차단', () => {
  it('이 탭에서 로그아웃한 뒤 허용 화면으로 옮겨도 다시 확인하지 않는다', async () => {
    await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    await open('/guide');
    calls = [];
    await act(async () => void (await logOut()));
    expect(calls).toEqual(['logout']);
    fireEvent.click(navLink('AI 연결'));
    await settle();
    fireEvent.click(navLink('사용 가이드'));
    await settle();
    expect(calls).toEqual(['logout']);
    expect(menu()).toBe('로그인');
  });

  it('로그아웃에 실패한 뒤에도 화면을 옮기면 복원을 시작하지 않는다', async () => {
    await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    await open('/guide');
    calls = [];
    replies.logout = reply(503);
    await act(async () => void (await logOut()));
    fireEvent.click(navLink('AI 연결'));
    await settle();
    expect(calls).toEqual(['logout']);
    expect(calls).not.toContain('refresh');
  });

  it('복원 중에 로그아웃하면 늦게 온 갱신 응답이 로그인을 되살리지 않는다', async () => {
    const release = hold('refresh');
    await open('/guide');
    let out!: Promise<unknown>;
    await act(async () => {
      out = logOut();
    });
    await release(200, { accessToken: 'synthetic-access' });
    await act(async () => void (await out));
    expect(devAiAuth.getStatus()).toBe('signed_out');
    expect(menu()).toBe('로그인');
    expect(calls).toEqual(['refresh', 'logout']);
  });

  it('로그아웃 뒤 다시 로그인하면 정상 상태로 돌아온다', async () => {
    await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    await open('/guide');
    await act(async () => void (await logOut()));
    await act(async () => {
      await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    });
    expect(menu()).toBe('내 계정');
    fireEvent.click(navLink('AI 연결'));
    await settle();
    expect(menu()).toBe('내 계정');
    expect(calls).not.toContain('refresh');
  });
});
