// RPL-605: 연결을 끊을 앱 고르기. 해제와 Google을 모두 연 빌드에서 스위치를 켜고 끄며 시험한다.
// 해제 흐름은 실제 구현이고, fetch와 최상위 이동만 가짜다. 모든 값은 합성이다.
const mocks = vi.hoisted(() => ({ assign: vi.fn() }));
vi.hoisted(() => {
  vi.stubEnv('VITE_BETA_API_ORIGIN', 'https://api.devai.ranikunlabs.com');
  vi.stubEnv('VITE_DEVAI_GOOGLE_LOGIN_ENABLED', 'true');
  vi.stubEnv('VITE_DEVAI_DISCONNECT_ENABLED', 'true');
});
vi.mock('@/lib/beta-api/disconnect-browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-browser')>();
  return {
    ...actual,
    flowDeps: () => ({ ...actual.flowDeps(), assign: mocks.assign }),
    startFlowDeps: () => ({ ...actual.startFlowDeps(), assign: mocks.assign }),
  };
});

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { DISCONNECT_APPS, OFFICIAL_APPS_COPY } from '@/constants/official-apps-copy';
import { GOOGLE_DISCONNECT_STORAGE_KEY } from '@/lib/beta-api/google-disconnect';

const SESSION = 'omai.disconnect.session';
const CHATGPT = 'https://chatgpt.com/oauth/client.json';
const EMAIL = 'a***@example.test';
const RETURN = '#interactionUid=uid-1&bindingHash=' + 'a'.repeat(64);

let calls: { path: string; body: string }[] = [];
function server(handoffStatus = 200) {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname.replace('/api/v1/auth/dev-ai', '');
      calls.push({ path, body: String(init.body ?? '') });
      if (path === '/session/refresh')
        return Response.json({ accessToken: 'synthetic-access', maskedEmail: EMAIL });
      if (path === '/session/login') return Response.json({ accessToken: 'synthetic-access' });
      if (path === '/google/signup')
        return Response.json({ kind: 'terms', maskedEmail: EMAIL, expiresIn: 600 });
      if (path === '/disconnect/handoff')
        return handoffStatus === 200
          ? Response.json({ nonce: 'synthetic-nonce', expiresAt: 4102444800 })
          : Response.json({ error: 'invalid_request' }, { status: handoffStatus });
      return new Response('{}', { status: 404 });
    }),
  );
}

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
}
async function openReturn(hash = RETURN) {
  window.history.replaceState(null, '', '/oauth/disconnect' + hash);
  await open('/oauth/disconnect');
}
const now = () => Math.floor(Date.now() / 1000);
const session = (clientId?: string, startedAt = now()) =>
  sessionStorage.setItem(
    SESSION,
    JSON.stringify({ disconnectKey: 'key-1', startedAt, ...(clientId ? { clientId } : {}) }),
  );
const mark = (step: string, clientId?: string) =>
  sessionStorage.setItem(
    GOOGLE_DISCONNECT_STORAGE_KEY,
    JSON.stringify({ step, at: now(), clientId }),
  );
const stored = (key: string) => JSON.parse(sessionStorage.getItem(key) ?? 'null');
const press = async (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const startedApp = () => new URL(mocks.assign.mock.lastCall![0]).searchParams.get('clientId');
async function loginAndSubmit() {
  fireEvent.change(document.getElementById('disconnect-login-id')!, {
    target: { value: 'synthetic01' },
  });
  fireEvent.change(document.getElementById('disconnect-login-password')!, {
    target: { value: 'synthetic-pw' },
  });
  await press('로그인');
}

beforeEach(() => {
  sessionStorage.clear();
  mocks.assign.mockClear();
  server();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.stubEnv('VITE_DEVAI_OFFICIAL_APPS_ENABLED', '');
});

describe('앱 고르기가 켜진 빌드', () => {
  beforeEach(() => vi.stubEnv('VITE_DEVAI_OFFICIAL_APPS_ENABLED', 'true'));

  it('처음에는 아무 앱도 고르지 않고, 고르기 전에는 두 방법 모두 시작할 수 없다', async () => {
    await open('/connect');
    const names = screen.getAllByRole('radio').map((radio) => {
      expect(radio).not.toBeChecked();
      return radio.closest('label')!.textContent;
    });
    expect(names).toEqual([
      'ChatGPT',
      'Claude',
      'Claude (클라이언트 ID를 직접 넣음)',
      'ChatGPT (클라이언트 ID를 직접 넣음)',
    ]);
    expect(screen.getByText(OFFICIAL_APPS_COPY.pickFirst)).toBeVisible();
    expect(screen.getByRole('button', { name: '연결 해제 시작' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Google로 로그인하고 연결 끊기' })).toBeDisabled();
    expect(document.body.textContent).not.toContain('https://chatgpt.com/oauth');
  });

  it('모르면 둘 다 끊으라고 알리고, 위쪽 안내와 ChatGPT 고르기가 어긋나지 않는다', async () => {
    await open('/connect');
    expect(screen.getByText(/잘 모르겠으면 두 가지를 차례로 끊으세요/)).toBeVisible();
    expect(screen.getByText(OFFICIAL_APPS_COPY.scope)).toBeVisible();
    expect(screen.getByText(OFFICIAL_APPS_COPY.preparing)).toBeVisible();
    expect(screen.getByText('ChatGPT에서 제거')).toBeVisible();
    expect(screen.getByText(OFFICIAL_APPS_COPY.chatgptRemove)).toBeVisible();
    expect(document.body.textContent).not.toMatch(
      /Claude 웹에서만 연결할 수 있어요|ChatGPT는 준비 중|등록해도 지금은 연결되지 않아요/,
    );
  });

  it('고른 표시는 브라우저 기본색이 아니라 브랜드 초록이다', async () => {
    await open('/connect');
    for (const radio of screen.getAllByRole('radio'))
      expect(radio.style.accentColor).toBe('var(--beta-accent)');
  });

  it.each(DISCONNECT_APPS)(
    '고른 앱($name)을 이름으로 확인시키고 그 앱으로 시작한다',
    async (app) => {
      await open('/connect');
      pick(app.name);
      expect(
        screen.getByText((_, node) => node?.textContent === app.name + OFFICIAL_APPS_COPY.confirm),
      ).toBeVisible();
      await press('연결 해제 시작');
      expect(startedApp()).toBe(app.clientId);
      expect(stored(SESSION).clientId).toBe(app.clientId);
    },
  );

  it('로그인하고 돌아오면 저장된 앱으로 이어 간다', async () => {
    session(CHATGPT);
    await openReturn();
    expect(screen.getByText('ChatGPT' + OFFICIAL_APPS_COPY.login)).toBeVisible();
    await loginAndSubmit();
    const handoff = calls.find((call) => call.path === '/disconnect/handoff');
    expect(JSON.parse(handoff!.body).clientId).toBe(CHATGPT);
    expect(mocks.assign.mock.lastCall![0]).toContain('/disconnect/consume#');
  });

  it('도중에 저장된 앱이 바뀌면 서버로 보내지 않는다', async () => {
    session(CHATGPT);
    await openReturn();
    session('devai-claude');
    await loginAndSubmit();
    expect(calls.map((call) => call.path)).not.toContain('/disconnect/handoff');
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it('다시 시도해도 같은 앱과 같은 키로 시작한다', async () => {
    session(CHATGPT);
    await openReturn('#retry');
    expect(
      screen.getByText('ChatGPT 연결 해제를 다시 시도할까요? 버튼을 누르면 시작해요.'),
    ).toBeVisible();
    await press('다시 시도');
    expect(startedApp()).toBe(CHATGPT);
    expect(stored(SESSION)).toMatchObject({ clientId: CHATGPT, disconnectKey: 'key-1' });
  });

  it('서버가 400으로 거부하면 이 앱은 지금 끊을 수 없다고 알리고 나갈 길을 준다', async () => {
    server(400);
    session(CHATGPT);
    await openReturn();
    await loginAndSubmit();
    expect(screen.getByText(OFFICIAL_APPS_COPY.refused)).toBeVisible();
    expect(screen.getByRole('link', { name: '연결 관리로 돌아가기' })).toBeVisible();
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it('Google 로그인을 다녀와도 고른 앱을 이어 쓰고, 다른 계정으로 다시 로그인해도 남는다', async () => {
    await open('/connect');
    pick('ChatGPT');
    const link = screen.getByRole('link', { name: 'Google로 로그인하고 연결 끊기' });
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    expect(stored(GOOGLE_DISCONNECT_STORAGE_KEY)).toMatchObject({
      step: 'login',
      clientId: CHATGPT,
    });
    cleanup();

    await open('/login/google/complete');
    expect(screen.getByRole('status')).toHaveTextContent('이 계정의 ChatGPT 연결을 끊으려면');
    expect(screen.queryByRole('radio')).toBeNull();
    const again = screen.getByRole('link', { name: '다른 Google 계정으로 다시 로그인' });
    again.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(again);
    expect(stored(GOOGLE_DISCONNECT_STORAGE_KEY).clientId).toBe(CHATGPT);
    await press('연결 해제 계속하기');
    expect(startedApp()).toBe(CHATGPT);
    cleanup();

    await openReturn();
    expect(screen.getByRole('status')).toHaveTextContent('계정의 ChatGPT 연결을 끊을까요?');
    await press('이 계정의 연결 끊기');
    const handoff = calls.find((call) => call.path === '/disconnect/handoff');
    expect(JSON.parse(handoff!.body).clientId).toBe(CHATGPT);
  });

  it.each([undefined, 'https://evil.example/client.json'])(
    'Google 표시의 앱이 없거나 목록 밖(%s)이면 짐작하지 않고 다시 고르게 한다',
    async (clientId) => {
      mark('login', clientId);
      await open('/login/google/complete');
      expect(screen.getByRole('button', { name: '연결 해제 계속하기' })).toBeDisabled();
      pick('Claude');
      await press('연결 해제 계속하기');
      expect(startedApp()).toBe('https://claude.ai/oauth/mcp-oauth-client-metadata');
    },
  );
});

describe.each(['', 'TRUE', '1', 'true '])('앱 고르기가 꺼진 빌드 (%j)', (value) => {
  beforeEach(() => vi.stubEnv('VITE_DEVAI_OFFICIAL_APPS_ENABLED', value));

  it('고르기와 새 문구가 없고 기존 앱으로 시작한다', async () => {
    await open('/connect');
    const section = within(document.getElementById('disconnect')!);
    expect(section.queryByRole('radio')).toBeNull();
    for (const text of Object.values(OFFICIAL_APPS_COPY))
      expect(document.body.textContent).not.toContain(text.trim());
    expect(screen.getByText(/ChatGPT는 준비 중이에요/)).toBeVisible();
    expect(screen.getByText(/등록해도 지금은 연결되지 않아요/)).toBeVisible();
    await press('연결 해제 시작');
    expect(startedApp()).toBe('devai-claude');
  });

  it('돌아온 화면의 문구와 거부 안내가 그대로다', async () => {
    server(400);
    session();
    await openReturn();
    expect(screen.getByText('연결 해제를 계속하려면 로그인해 주세요.')).toBeVisible();
    await loginAndSubmit();
    expect(screen.getByText('연결 해제를 처음부터 다시 시도해 주세요.')).toBeVisible();
  });
});
