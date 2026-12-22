import { StrictMode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppRouter } from '@/app/AppRouter';

// 테스트에서만 해제 설정과 준비 확인 플래그를 켠다. 가짜 값이다. 운영 상수는 건드리지 않는다.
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

vi.mock('@/lib/beta-api/wake', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/wake')>();
  return { ...actual, WAKE_FLOW_ENABLED: true };
});

const BINDING = 'a'.repeat(64);
const SESSION_KEY = 'omai.disconnect.session';
const API = 'https://api.devai.ranikunlabs.com';

type Reply = { status: number; body?: unknown };

// 경로별 응답표. ready는 순서대로 소비하고 마지막 응답을 반복한다.
function route(opts: { login: Reply; ready: Reply[]; wake?: Reply }) {
  let readyIndex = 0;
  return vi.fn(async (url: string) => {
    if (url === `${API}/api/v1/auth/dev-ai/session/login`) {
      return new Response(opts.login.body === undefined ? '' : JSON.stringify(opts.login.body), {
        status: opts.login.status,
      });
    }
    if (url === `${API}/api/v1/auth/ready`) {
      const reply = opts.ready[Math.min(readyIndex, opts.ready.length - 1)];
      readyIndex += 1;
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
        status: reply.status,
      });
    }
    if (url === `${API}/api/v1/auth/wake`) {
      return new Response(null, { status: (opts.wake ?? { status: 202 }).status });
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

const callsTo = (fetch: ReturnType<typeof vi.fn>, suffix: string) =>
  fetch.mock.calls.filter(([url]) => String(url).endsWith(suffix)).length;

describe('disconnect return: 로그인 실패 뒤 서버 준비 대기 (flag ON)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('wakes once on 503, polls ready, then asks the user to log in again', async () => {
    startedSession();
    const fetch = route({
      login: { status: 503 },
      ready: [
        { status: 200, body: { ready: false } },
        { status: 200, body: { ready: true } },
      ],
      wake: { status: 202 },
    });
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', 'pw-secret');

    expect(await screen.findByText(/서버를 깨우는 중입니다/)).toBeVisible();
    // 3초 간격 조회 뒤 준비가 확인되면 다시 로그인 폼이 열린다.
    expect(
      await screen.findByText('서버가 준비됐어요. 다시 로그인해 주세요.', {}, { timeout: 6_000 }),
    ).toHaveTextContent('서버가 준비됐어요. 다시 로그인해 주세요.');
    expect(callsTo(fetch, '/api/v1/auth/wake')).toBe(1);
    expect(callsTo(fetch, '/api/v1/auth/ready')).toBe(2);
    expect(callsTo(fetch, '/handoff')).toBe(0);
    // 로그인은 재시도하지 않는다. 자동 재시도하면 비밀번호가 다시 전송되기 때문이다.
    expect(callsTo(fetch, '/api/v1/auth/dev-ai/session/login')).toBe(1);
    // 비밀번호는 보존하지 않는다. 제출 뒤 입력칸이 비어 있다.
    expect((document.getElementById('disconnect-login-password') as HTMLInputElement).value).toBe(
      '',
    );
  }, 15_000);

  it('shows 다시 시도 when wake fails, and the retry checks ready first without a second wake', async () => {
    startedSession();
    const fetch = route({
      login: { status: 503 },
      ready: [
        { status: 200, body: { ready: false } },
        { status: 200, body: { ready: true } },
      ],
      wake: { status: 500 },
    });
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', 'pw');

    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(
      await screen.findByText('서버가 준비됐어요. 다시 로그인해 주세요.', {}, { timeout: 2_000 }),
    ).toHaveTextContent('서버가 준비됐어요. 다시 로그인해 주세요.');
    expect(callsTo(fetch, '/api/v1/auth/wake')).toBe(1);
    expect(callsTo(fetch, '/api/v1/auth/ready')).toBe(2);
  });

  it('does not wait for a 401 (wrong credentials): no ready and no wake', async () => {
    startedSession();
    const fetch = route({
      login: { status: 401 },
      ready: [{ status: 200, body: { ready: false } }],
    });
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
    expect(callsTo(fetch, '/api/v1/auth/ready')).toBe(0);
    expect(callsTo(fetch, '/api/v1/auth/wake')).toBe(0);
  });

  it('sends one wake under StrictMode double effects', async () => {
    startedSession();
    const fetch = route({
      login: { status: 503 },
      ready: [{ status: 200, body: { ready: false } }],
      wake: { status: 500 },
    });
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
    await screen.findByRole('button', { name: '다시 시도' });
    expect(callsTo(fetch, '/api/v1/auth/wake')).toBe(1);
  });
});
