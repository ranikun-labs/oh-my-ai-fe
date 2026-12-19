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
const PASSWORD = 'pw-secret-789';
const NONCE = 'NONCE-VALUE-0123456789';
const BINDING = 'a'.repeat(64);
const SESSION_KEY = 'omai.disconnect.session';
const HANDOFF = '/api/v1/auth/dev-ai/disconnect/handoff';
const LOGIN = '/api/v1/auth/dev-ai/session/login';

function forgedFragment() {
  window.history.replaceState(
    null,
    '',
    `/oauth/disconnect#interactionUid=uid-forged&bindingHash=${BINDING}`,
  );
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/oauth/disconnect']}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('return page hardening (MINOR-1, MINOR-2, 503)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('FAIL→PASS: a forged fragment with no local session shows no form and sends no login request', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    expect(await screen.findByRole('heading', { name: '평소 쓰는 AI에 연결해요' })).toBeVisible();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('an expired local session shows only the retry button, no form, no request', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        disconnectKey: 'key-disconnect-1',
        startedAt: Math.floor(Date.now() / 1000) - 601,
      }),
    );
    forgedFragment();
    renderPage();
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeVisible();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('② 503 shows 진행 중, is not shown as success, and restarts only on the user click (no auto retry)', async () => {
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        disconnectKey: 'key-disconnect-1',
        startedAt: Math.floor(Date.now() / 1000),
      }),
    );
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
    fireEvent.change(document.getElementById('disconnect-login-id')!, {
      target: { value: 'user-1' },
    });
    fireEvent.change(document.getElementById('disconnect-login-password')!, {
      target: { value: PASSWORD },
    });
    fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
    expect(await screen.findByRole('status')).toHaveTextContent('진행 중');
    expect(document.querySelector('main')?.textContent ?? '').not.toContain('완료');
    await new Promise((r) => setTimeout(r, 30));
    expect(fetch).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '다시 시작' }));
    expect(JSON.parse(window.sessionStorage.getItem(SESSION_KEY)!).disconnectKey).toBe(
      'key-disconnect-1',
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('the token, password, and nonce never reach the console, storage, or the URL', async () => {
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        disconnectKey: 'key-disconnect-1',
        startedAt: Math.floor(Date.now() / 1000),
      }),
    );
    const logs = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'info'),
    ];
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith(LOGIN))
        return new Response(JSON.stringify({ accessToken: TOKEN }), { status: 200 });
      if (url.endsWith(HANDOFF))
        return new Response(
          JSON.stringify({ nonce: NONCE, expiresAt: Math.floor(Date.now() / 1000) + 30 }),
          { status: 200 },
        );
      return new Response('', { status: 200 });
    });
    vi.stubGlobal('fetch', fetch);
    forgedFragment();
    renderPage();
    await screen.findByLabelText('비밀번호');
    fireEvent.change(document.getElementById('disconnect-login-id')!, {
      target: { value: 'user-1' },
    });
    fireEvent.change(document.getElementById('disconnect-login-password')!, {
      target: { value: PASSWORD },
    });
    fireEvent.submit(document.querySelector('form[aria-label="연결 해제 로그인"]')!);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));

    const secrets = [TOKEN, PASSWORD, NONCE];
    for (const spy of logs) {
      for (const call of spy.mock.calls)
        for (const secret of secrets) expect(JSON.stringify(call)).not.toContain(secret);
    }
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < storage.length; i += 1) {
        const value = storage.getItem(storage.key(i)!)!;
        for (const secret of secrets) expect(value).not.toContain(secret);
      }
    }
    for (const secret of secrets) expect(window.location.href).not.toContain(secret);
    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('');
  });
});
