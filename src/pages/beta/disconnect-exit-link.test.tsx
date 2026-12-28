import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

// 실패 화면에서 연결 관리로 나가는 링크를 시험한다. 설정 값은 가짜다. 테스트마다 켜고 끈다.
const testConfig = vi.hoisted(() => ({
  enabled: false,
  clientId: 'client-dev-ai',
  oauthHost: 'https://oauth.example.test',
  startPath: '/disconnect/start',
  consumePath: '/disconnect/consume',
  handoffOrigin: 'https://api.devai.ranikunlabs.com',
}));

vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>();
  return { ...actual, DISCONNECT_CONFIG: testConfig };
});

vi.mock('@/lib/beta-api/wake', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/wake')>();
  return { ...actual, WAKE_FLOW_ENABLED: true };
});

const BINDING = 'a'.repeat(64);
const SESSION_KEY = 'omai.disconnect.session';
const API = 'https://api.devai.ranikunlabs.com';
const EXIT_NAME = 'AI 연결 관리로 돌아가기';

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

describe('disconnect failure screens: 연결 관리로 나가는 링크', () => {
  beforeEach(() => {
    testConfig.enabled = false;
    window.history.replaceState(
      null,
      '',
      `/oauth/disconnect#interactionUid=uid-1&bindingHash=${BINDING}`,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('unavailable screen (feature OFF) keeps its message and adds a focusable link to /connect#disconnect', async () => {
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('지금은 연결 해제를 시작할 수 없어요.');
    const link = screen.getByRole('link', { name: EXIT_NAME });
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/connect#disconnect');
    // 링크는 상태 문구 영역 밖에 있다. 읽기 전용 알림 내용이 바뀌지 않는다.
    expect(status).not.toContainElement(link);
  });

  it('wake retry screen (wake request fails) offers the same exit link next to 다시 시도', async () => {
    testConfig.enabled = true;
    startedSession();
    const fetch = vi.fn(async (url: string) => {
      if (url === `${API}/api/v1/auth/dev-ai/session/login`) {
        return new Response('', { status: 503 });
      }
      if (url === `${API}/api/v1/auth/ready`) {
        return new Response(JSON.stringify({ ready: false }), { status: 200 });
      }
      if (url === `${API}/api/v1/auth/wake`) {
        return new Response(null, { status: 500 });
      }
      return new Response('', { status: 200 });
    });
    vi.stubGlobal('fetch', fetch);
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    await screen.findByLabelText('비밀번호');
    submitLogin('user-1', 'pw');

    expect(
      await screen.findByRole('button', { name: '다시 시도' }, { timeout: 6_000 }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: EXIT_NAME })).toHaveAttribute(
      'href',
      '/connect#disconnect',
    );
  }, 10_000);
});
