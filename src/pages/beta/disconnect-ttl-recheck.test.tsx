import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { checkReturnSession, type KeyValueStore } from '@/lib/beta-api/disconnect-handoff';

// 테스트에서만 기능을 켠 설정을 쓴다. 가짜 값이다. 운영 상수는 건드리지 않는다.
// ① 이동 URL은 confirmRetry에 넘기는 deps.assign을 기록기로 바꿔서 확인한다(jsdom은 실제 이동을 하지 않는다).
const nav = vi.hoisted(() => ({ urls: [] as string[] }));

vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>();
  return {
    ...actual,
    DISCONNECT_CONFIG: {
      enabled: true,
      clientId: 'client-dev-ai',
      oauthHost: 'https://oauth.example.test',
      startPath: '/disconnect/start',
      consumePath: '/disconnect/consume',
      handoffOrigin: 'https://api.devai.ranikunlabs.com',
    },
    confirmRetry: (
      deps: import('@/lib/beta-api/disconnect-handoff').FlowDeps,
      config: import('@/lib/beta-api/disconnect-handoff').DisconnectConfig,
      clientId: string,
    ) =>
      actual.confirmRetry(
        { ...deps, assign: (url: string) => void nav.urls.push(url) },
        config,
        clientId,
      ),
  };
});

const TOKEN = 'LOGIN-TOKEN-TTL-456';
const PASSWORD = 'pw-secret-ttl-012';
const BINDING = 'b'.repeat(64);
const SESSION_KEY = 'omai.disconnect.session';
const HANDOFF = '/api/v1/auth/dev-ai/disconnect/handoff';
const LOGIN = '/api/v1/auth/dev-ai/session/login';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

function storeStartedAt(startedAt: number): KeyValueStore {
  return memoryStore({
    [SESSION_KEY]: JSON.stringify({ disconnectKey: 'key-ttl-1', startedAt }),
  });
}

function forgedFragment() {
  window.history.replaceState(
    null,
    '',
    `/oauth/disconnect#interactionUid=uid-ttl&bindingHash=${BINDING}`,
  );
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/oauth/disconnect']}>
      <AppRouter />
    </MemoryRouter>,
  );
}

function fillFields() {
  fireEvent.change(document.getElementById('disconnect-login-id')!, {
    target: { value: 'user-1' },
  });
  fireEvent.change(document.getElementById('disconnect-login-password')!, {
    target: { value: PASSWORD },
  });
}

function fillAndSubmit() {
  fillFields();
  fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
}

function loginCalls(fetch: ReturnType<typeof vi.fn>) {
  return fetch.mock.calls.filter((call) => String(call[0]).endsWith(LOGIN));
}

describe('checkReturnSession boundary (R-01, R-03)', () => {
  const NOW = 1_700_000_000;

  it('600 seconds elapsed is still ok (boundary unchanged)', () => {
    expect(checkReturnSession(storeStartedAt(NOW - 600), NOW)).toBe('ok');
  });

  it('601 seconds elapsed is expired', () => {
    expect(checkReturnSession(storeStartedAt(NOW - 601), NOW)).toBe('expired');
  });

  it('negative elapsed (clock moved backwards) is expired, fail closed', () => {
    expect(checkReturnSession(storeStartedAt(NOW + 1), NOW)).toBe('expired');
  });

  it('exactly now is ok', () => {
    expect(checkReturnSession(storeStartedAt(NOW), NOW)).toBe('ok');
  });

  it('no stored session is no_session', () => {
    expect(checkReturnSession(memoryStore(), NOW)).toBe('no_session');
  });
});

describe('login request re-check and submit lock (R-01, R-03)', () => {
  const NOW_S = 1_700_000_000;
  let dateSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    nav.urls.length = 0;
    dateSpy = vi.spyOn(Date, 'now').mockReturnValue(NOW_S * 1000);
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ disconnectKey: 'key-ttl-1', startedAt: NOW_S }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('FAIL→PASS: a session that expires while the form is open sends no login request', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fillFields();
    // 폼을 연 뒤 601초가 지난 상태에서 제출한다.
    dateSpy.mockReturnValue((NOW_S + 601) * 1000);
    fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeVisible();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(loginCalls(fetch)).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(SESSION_KEY)).not.toBeNull();
  });

  it('clock moved backwards while the form is open is treated as expired (fail closed)', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fillFields();
    dateSpy.mockReturnValue((NOW_S - 5) * 1000);
    fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeVisible();
    expect(loginCalls(fetch)).toHaveLength(0);
  });

  it('two synchronous submits send exactly one login request', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith(LOGIN)) return new Response('', { status: 503 });
      return new Response('', { status: 200 });
    });
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fillAndSubmit();
    const form = document.querySelector('form[aria-label="연결 해제 로그인"]')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(loginCalls(fetch)).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(loginCalls(fetch)).toHaveLength(1);
  });

  it('after ② 503, clicking 다시 시작 navigates to ① exactly once with the stored key', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith(LOGIN))
        return new Response(JSON.stringify({ accessToken: TOKEN }), { status: 200 });
      if (url.endsWith(HANDOFF)) return new Response('', { status: 503 });
      return new Response('', { status: 200 });
    });
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fillAndSubmit();
    expect(await screen.findByRole('status')).toHaveTextContent('진행 중');
    expect(nav.urls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '다시 시작' }));
    expect(nav.urls).toHaveLength(1);
    const url = new URL(nav.urls[0]!);
    expect(url.origin + url.pathname).toBe('https://oauth.example.test/disconnect/start');
    expect(url.searchParams.get('clientId')).toBe('client-dev-ai');
    expect(url.searchParams.get('disconnectKey')).toBe('key-ttl-1');
  });
});

describe('resume expiry unification and submit recovery (D-m01, D-m02, D-m03)', () => {
  const NOW_S = 1_700_000_000;
  let dateSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    nav.urls.length = 0;
    dateSpy = vi.spyOn(Date, 'now').mockReturnValue(NOW_S * 1000);
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ disconnectKey: 'key-ttl-1', startedAt: NOW_S }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('FAIL→PASS (D-m01): the clock moving before the start time during the login wait sends no ② request', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith(LOGIN)) {
        // 로그인 응답을 기다리는 동안 시계가 시작 시각 이전으로 간다.
        dateSpy.mockReturnValue((NOW_S - 10) * 1000);
        return new Response(JSON.stringify({ accessToken: TOKEN }), { status: 200 });
      }
      return new Response('', { status: 200 });
    });
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fillAndSubmit();
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeVisible();
    const handoffCalls = fetch.mock.calls.filter((call) => String(call[0]).endsWith(HANDOFF));
    expect(handoffCalls).toHaveLength(0);
    expect(nav.urls).toHaveLength(0);
  });

  it('a storage read that throws shows the failed copy, releases the lock, and leaks no secret', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fillFields();
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
    expect(await screen.findByText('요청을 처리하지 못했어요. 다시 시도해 주세요.')).toBeVisible();
    expect(loginCalls(fetch)).toHaveLength(0);
    expect(document.body.innerHTML).not.toContain(PASSWORD);
    // 잠금이 풀렸으므로 저장소가 복구되면 다시 제출할 수 있다.
    getItem.mockRestore();
    fillFields();
    fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
    await waitFor(() => expect(loginCalls(fetch)).toHaveLength(1));
  });

  it('after a login failure, one real resubmit sends exactly one more login request', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fillAndSubmit();
    expect(
      await screen.findByText('아이디·비밀번호가 맞지 않거나 이메일 인증이 완료되지 않았습니다.'),
    ).toBeVisible();
    expect(loginCalls(fetch)).toHaveLength(1);
    fillFields();
    fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
    await waitFor(() => expect(loginCalls(fetch)).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 30));
    expect(loginCalls(fetch)).toHaveLength(2);
  });
});
