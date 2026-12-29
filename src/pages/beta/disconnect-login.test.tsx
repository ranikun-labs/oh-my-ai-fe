import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

// 테스트에서만 기능을 켠 설정을 쓴다. 가짜 값이다. 운영 상수는 건드리지 않는다.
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
  };
});

const TOKEN = 'LOGIN-TOKEN-123';
const REFRESH = 'REFRESH-SECRET-456';
const BINDING = 'a'.repeat(64);
const SESSION_KEY = 'omai.disconnect.session';

function fakeFetch(loginResponse: () => Response) {
  return vi.fn(async (url: string) => {
    if (url.endsWith('/api/v1/auth/dev-ai/session/login')) return loginResponse();
    if (url.endsWith('/api/v1/auth/dev-ai/disconnect/handoff')) {
      return new Response(
        JSON.stringify({
          nonce: 'NONCE-VALUE-0123456789',
          expiresAt: Math.floor(Date.now() / 1000) + 30,
        }),
        {
          status: 200,
        },
      );
    }
    return new Response('', { status: 200 });
  });
}

function startedSession() {
  window.sessionStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ disconnectKey: 'key-disconnect-1', startedAt: Math.floor(Date.now() / 1000) }),
  );
  window.history.replaceState(
    null,
    '',
    `/oauth/disconnect#interactionUid=uid-1&bindingHash=${BINDING}`,
  );
}

function submitLogin(userId: string, password: string) {
  fireEvent.change(document.getElementById('disconnect-login-id')!, { target: { value: userId } });
  fireEvent.change(document.getElementById('disconnect-login-password')!, {
    target: { value: password },
  });
  fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
}

describe('disconnect login inside the return screen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('logs in, sends the token only as Bearer to ②, and never stores it', async () => {
    startedSession();
    const fetch = fakeFetch(
      () =>
        new Response(JSON.stringify({ accessToken: TOKEN, refreshToken: REFRESH }), {
          status: 200,
        }),
    );
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    const password = (await screen.findByLabelText('비밀번호')) as HTMLInputElement;
    submitLogin('user-1', 'pw-secret');
    await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(2));

    const [loginUrl, loginInit] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(loginUrl).toBe('https://api.devai.ranikunlabs.com/api/v1/auth/dev-ai/session/login');
    expect(loginInit.credentials).toBe('omit');
    expect(JSON.parse(loginInit.body as string)).toEqual({
      loginId: 'user-1',
      password: 'pw-secret',
    });
    expect(password.value).toBe('');

    const [handoffUrl, handoffInit] = fetch.mock.calls[1] as unknown as [string, RequestInit];
    expect(handoffUrl).toBe(
      'https://api.devai.ranikunlabs.com/api/v1/auth/dev-ai/disconnect/handoff',
    );
    expect((handoffInit.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);

    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < storage.length; i += 1) {
        const value = storage.getItem(storage.key(i)!)!;
        expect(value).not.toContain(TOKEN);
        expect(value).not.toContain(REFRESH);
      }
    }
    expect(window.location.href).not.toContain(TOKEN);
  });

  it('shows the invalid-credentials copy on 401 and never shows the server body', async () => {
    startedSession();
    const fetch = fakeFetch(() => new Response('SERVER-BODY-SECRET', { status: 401 }));
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', 'wrong');
    expect(await screen.findByRole('status')).toHaveTextContent(
      '아이디·비밀번호가 맞지 않거나 이메일 인증이 완료되지 않았습니다.',
    );
    expect(document.body.textContent).not.toContain('SERVER-BODY-SECRET');
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/handoff'))).toBe(false);
  });

  it('shows 진행 중 on 503 and does not retry on its own', async () => {
    startedSession();
    const fetch = fakeFetch(() => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', 'pw');
    expect(await screen.findByRole('status')).toHaveTextContent('진행 중');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends login once under StrictMode double effects', async () => {
    startedSession();
    const fetch = fakeFetch(
      () => new Response(JSON.stringify({ accessToken: TOKEN }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/oauth/disconnect']}>
          <AppRouter />
        </MemoryRouter>
      </StrictMode>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', 'pw');
    await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(2));
    const loginCalls = fetch.mock.calls.filter(([url]) =>
      String(url).endsWith('/api/v1/auth/dev-ai/session/login'),
    );
    expect(loginCalls).toHaveLength(1);
  });
});

describe('disconnect login: 빈 칸은 서버로 보내지 않는다', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('아이디가 비어 있으면 로그인 요청 없이 로그인 화면과 같은 안내를 보인다', async () => {
    startedSession();
    const fetch = fakeFetch(() => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('', 'some-password');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이메일 또는 아이디를 입력해 주세요.',
    );
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/session/login'))).toBe(false);
  });

  it('비밀번호가 비어 있으면 로그인 요청 없이 같은 안내를 보인다', async () => {
    startedSession();
    const fetch = fakeFetch(() => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', '');
    expect(await screen.findByRole('alert')).toHaveTextContent('비밀번호를 입력해 주세요.');
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/session/login'))).toBe(false);
  });
});

describe('disconnect login: 빈 칸의 접근성과 실패 안내 분리', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('빈 아이디는 칸으로 초점을 옮기고 오류와 예전 아이디 안내를 칸에 연결한다', async () => {
    startedSession();
    vi.stubGlobal(
      'fetch',
      fakeFetch(() => new Response('{}', { status: 200 })),
    );
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('', 'some-password');
    const id = document.getElementById('disconnect-login-id')!;
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이메일 또는 아이디를 입력해 주세요.',
    );
    expect(id).toHaveAttribute('aria-invalid', 'true');
    expect(id.getAttribute('aria-describedby')).toContain('disconnect-login-id-note');
    expect(id.getAttribute('aria-describedby')).toContain('disconnect-login-missing');
    expect(id).toHaveFocus();
  });

  it('빈 비밀번호는 비밀번호 칸으로 초점을 옮긴다', async () => {
    startedSession();
    vi.stubGlobal(
      'fetch',
      fakeFetch(() => new Response('{}', { status: 200 })),
    );
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', '');
    expect(await screen.findByRole('alert')).toHaveTextContent('비밀번호를 입력해 주세요.');
    const password = document.getElementById('disconnect-login-password')!;
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveFocus();
  });

  it('빈 칸 안내가 나오면 앞선 로그인 실패의 인증 링크를 숨긴다', async () => {
    startedSession();
    vi.stubGlobal(
      'fetch',
      fakeFetch(() => new Response('SERVER-BODY-SECRET', { status: 401 })),
    );
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', 'wrong');
    expect(await screen.findByRole('link', { name: /이메일 인증/ })).toBeVisible();
    submitLogin('', 'wrong');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이메일 또는 아이디를 입력해 주세요.',
    );
    expect(screen.queryByRole('link', { name: /이메일 인증/ })).toBeNull();
  });

  it('앞뒤 공백을 지운 아이디로 보낸다', async () => {
    startedSession();
    const fetch = fakeFetch(() => new Response('SERVER-BODY-SECRET', { status: 401 }));
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('  user-1  ', 'wrong');
    await screen.findByRole('status');
    const loginCall = fetch.mock.calls.find(([url]) => String(url).endsWith('/session/login')) as
      [string, RequestInit] | undefined;
    expect(String(loginCall?.[1]?.body)).toContain('user-1');
    expect(String(loginCall?.[1]?.body)).not.toContain('  user-1');
  });
});
