// RPL-557: Google로 가입한 이용자의 연결 해제(인증 계약 M.7.6). 승인된 API 주소가 있는 빌드를 시험한다.
// 인증 클라이언트와 해제 흐름은 실제 구현이고, fetch와 최상위 이동만 가짜다. 모든 값은 합성이다.
const mocks = vi.hoisted(() => ({ assign: vi.fn() }));
vi.hoisted(() => {
  vi.stubEnv('VITE_BETA_API_ORIGIN', 'https://api.devai.ranikunlabs.com');
});
vi.mock('@/lib/beta-api/disconnect-browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-browser')>();
  return {
    ...actual,
    flowDeps: () => ({ ...actual.flowDeps(), assign: mocks.assign }),
    startFlowDeps: () => ({ ...actual.startFlowDeps(), assign: mocks.assign }),
  };
});

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { GOOGLE_DISCONNECT_STORAGE_KEY } from '@/lib/beta-api/google-disconnect';
import { installWebLocks, removeWebLocks } from '@/test/web-locks.testhelper';

const START = 'https://api.devai.ranikunlabs.com/api/v1/auth/dev-ai/google/start';
const TOKEN = 'synthetic-google-access';
const EMAIL = 'a***@example.test';
const RETURN = `#interactionUid=uid-1&bindingHash=${'a'.repeat(64)}`;
type Reply = [number, unknown];

let calls: { path: string; auth?: string; credentials?: string }[] = [];
function server(replies: { refresh?: Reply; handoff?: Reply }) {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname.replace('/api/v1/auth/dev-ai', '');
      calls.push({
        path,
        auth: (init.headers as Record<string, string>).Authorization,
        credentials: init.credentials,
      });
      const [status, body] =
        path === '/session/refresh'
          ? (replies.refresh ?? [200, { accessToken: TOKEN, maskedEmail: EMAIL }])
          : path === '/disconnect/handoff'
            ? (replies.handoff ?? [200, { nonce: 'synthetic-nonce', expiresAt: 4102444800 }])
            : [404, {}];
      return new Response(JSON.stringify(body), { status });
    }),
  );
}
const paths = () => calls.map((call) => call.path);

const mark = (step: string, at = Math.floor(Date.now() / 1000)) =>
  sessionStorage.setItem(GOOGLE_DISCONNECT_STORAGE_KEY, JSON.stringify({ step, at }));
const session = () =>
  sessionStorage.setItem(
    'omai.disconnect.session',
    JSON.stringify({ disconnectKey: 'key-1', startedAt: Math.floor(Date.now() / 1000) }),
  );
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
async function openReturn() {
  window.history.replaceState(null, '', `/oauth/disconnect${RETURN}`);
  await open('/oauth/disconnect');
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) =>
  act(async () => {
    fireEvent.click(button(name));
  });

describe('Google 이용자의 연결 해제', () => {
  beforeEach(() => {
    // Web Locks가 있는 브라우저를 흉내 낸다(RPL-446 E-01). 없는 경우는 web-session-restore 시험이 맡는다.
    installWebLocks();
    mocks.assign.mockReset();
    sessionStorage.clear();
    server({});
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    removeWebLocks();
    window.history.replaceState(null, '', '/');
  });

  it('연결 화면은 두 방법을 나눠 보이고, Google은 새 로그인부터 시작한다', async () => {
    await open('/connect');
    expect(button('연결 해제 시작')).toBeVisible();
    const link = screen.getByRole('link', { name: 'Google로 로그인하고 연결 끊기' });
    expect(link).toHaveAttribute('href', START);
    // RPL-446: 연결 화면을 여는 것만으로 남은 로그인을 한 번 확인한다(새 동작). Google 링크를 누르는 것은 요청을 만들지 않는다.
    expect(paths()).toEqual(['/session/refresh']);
    fireEvent.click(link);
    expect(sessionStorage.getItem(GOOGLE_DISCONNECT_STORAGE_KEY)).toMatch(/"step":"login"/);
    expect(paths()).toEqual(['/session/refresh']);
    // 이메일 절차를 시작하면 남은 Google 표시를 지운다.
    await click('연결 해제 시작');
    expect(sessionStorage.getItem(GOOGLE_DISCONNECT_STORAGE_KEY)).toBeNull();
  });

  it.each([
    [429, /요청이 많아 잠시 제한됐어요. 잠시 뒤/],
    [503, /일시적인 문제일 수 있어요. 잠시 뒤 다시 시도해 주세요./],
    [401, null],
  ])('계정 확인이 %s이면 두 화면 모두 알맞은 이유만 더한다', async (status, copy) => {
    for (const screenName of ['complete', 'return']) {
      server({ refresh: [status, {}] });
      if (screenName === 'complete') {
        mark('login');
        await open('/login/google/complete');
      } else {
        session();
        mark('google');
        await openReturn();
      }
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('Google로 다시 로그인해 주세요');
      if (copy === null) expect(alert).not.toHaveTextContent('잠시 뒤');
      else expect(alert).toHaveTextContent(copy);
      expect(paths()).toEqual(['/session/refresh']);
      cleanup();
      sessionStorage.clear();
    }
  });

  it('새 로그인 뒤 계정을 보여 주고, 눌러야 해제를 시작한다', async () => {
    mark('login');
    await open('/login/google/complete');
    expect(screen.getByText(/a\*\*\*@example\.test 계정으로 로그인했어요/)).toBeVisible();
    expect(paths()).toEqual(['/session/refresh']);
    expect(mocks.assign).not.toHaveBeenCalled();
    const next = button('연결 해제 계속하기');
    await act(async () => {
      fireEvent.click(next);
      fireEvent.click(next);
    });
    expect(mocks.assign).toHaveBeenCalledTimes(1);
    expect(mocks.assign.mock.calls[0]![0]).toMatch(/\/disconnect\/start\?clientId=/);
    expect(sessionStorage.getItem(GOOGLE_DISCONNECT_STORAGE_KEY)).toMatch(/"step":"google"/);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(/synthetic|example\.test/);
  });

  it('저장이 막히면 Google 표시를 남기지 못하므로 이동하지 않고 안내한다', async () => {
    mark('login');
    await open('/login/google/complete');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      await act(async () => {
        fireEvent.click(button('연결 해제 계속하기'));
      });
      expect(mocks.assign).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('브라우저에 값을 저장하지 못해');
    } finally {
      setItem.mockRestore();
    }
  });

  it('Google 표시는 저장되고 해제 키 저장만 실패하면 안내하고, 표시를 지운 뒤 다시 누를 수 있다', async () => {
    mark('login');
    await open('/login/google/complete');
    const realSetItem = Storage.prototype.setItem;
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === 'omai.disconnect.session') {
        throw new DOMException('full', 'QuotaExceededError');
      }
      return realSetItem.call(this, key, value);
    });
    try {
      await act(async () => {
        fireEvent.click(button('연결 해제 계속하기'));
      });
      expect(mocks.assign).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('브라우저에 값을 저장하지 못해');
      expect(sessionStorage.getItem(GOOGLE_DISCONNECT_STORAGE_KEY)).toBeNull();
    } finally {
      setItem.mockRestore();
    }
    await act(async () => {
      fireEvent.click(button('연결 해제 계속하기'));
    });
    expect(mocks.assign).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('돌아오면 갱신을 한 번만 하고, 계정을 확인해 누른 뒤에만 그 토큰으로 끊는다', async () => {
    session();
    mark('google');
    await openReturn();
    expect(screen.getByText(/a\*\*\*@example\.test 계정의 AI 연결을 끊을까요/)).toBeVisible();
    expect(screen.queryByLabelText('비밀번호')).toBeNull();
    expect(paths()).toEqual(['/session/refresh']);
    const confirm = button('이 계정의 연결 끊기');
    await act(async () => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });
    expect(calls).toMatchObject([
      { path: '/session/refresh', credentials: 'include' },
      { path: '/disconnect/handoff', auth: `Bearer ${TOKEN}`, credentials: 'omit' },
    ]);
    expect(mocks.assign).toHaveBeenCalledTimes(1);
    expect(mocks.assign.mock.calls[0]![0]).toMatch(/\/disconnect\/consume#nonce=/);
    expect(JSON.stringify([{ ...sessionStorage }, { ...localStorage }])).not.toMatch(
      /synthetic|example\.test/,
    );
  });

  it('다른 Google 계정으로 로그인돼 있으면 그 계정을 보여 주고 저절로 끊지 않는다', async () => {
    session();
    mark('google');
    server({ refresh: [200, { accessToken: TOKEN, maskedEmail: 'b***@example.test' }] });
    await openReturn();
    expect(screen.getByText(/b\*\*\*@example\.test 계정의 AI 연결을 끊을까요/)).toBeVisible();
    expect(screen.getByRole('link', { name: '다른 Google 계정으로 다시 로그인' })).toHaveAttribute(
      'href',
      START,
    );
    expect(paths()).toEqual(['/session/refresh']);
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it.each([
    ['가린 이메일 없음(이메일 로그인 포함)', [200, { accessToken: TOKEN }]],
    ['빈 이메일', [200, { accessToken: TOKEN, maskedEmail: '' }]],
    ['로그인 만료', [401, { error: 'invalid_grant' }]],
    ['일시 장애', [503, {}]],
  ] as [string, Reply][])('%s이면 진행하지 않고 다시 갱신하지도 않는다', async (_name, refresh) => {
    session();
    mark('google');
    server({ refresh });
    await openReturn();
    expect(screen.getByText('Google로 다시 로그인해 주세요')).toBeVisible();
    expect(screen.queryByRole('button', { name: '이 계정의 연결 끊기' })).toBeNull();
    expect(paths()).toEqual(['/session/refresh']);
  });

  it('로그인한 지 10분이 지나 거절되면 갱신하지 않고 Google 로그인부터 다시 하게 한다', async () => {
    session();
    mark('google');
    server({ handoff: [403, { error: 'RECENT_LOGIN_REQUIRED' }] });
    await openReturn();
    await click('이 계정의 연결 끊기');
    expect(screen.getByText('Google로 다시 로그인해 주세요')).toBeVisible();
    expect(screen.getByText(/연결은 아직 끊기지 않았어요/)).toBeVisible();
    expect(paths()).toEqual(['/session/refresh', '/disconnect/handoff']);
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it('돌아온 화면을 새로고침하면 요청 없이 연결 안내로 간다', async () => {
    session();
    mark('google');
    window.history.replaceState(null, '', '/oauth/disconnect');
    await open('/oauth/disconnect');
    expect(document.getElementById('disconnect')).not.toBeNull();
    expect(calls).toEqual([]);
  });

  it('취소하면 표시를 지우고 요청을 더 보내지 않는다', async () => {
    session();
    mark('google');
    await openReturn();
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: '취소하고 연결 안내로 돌아가기' }));
    });
    expect(sessionStorage.getItem(GOOGLE_DISCONNECT_STORAGE_KEY)).toBeNull();
    expect(paths()).toEqual(['/session/refresh']);
  });

  it('Google 로그인을 취소하고 돌아오면 끊기지 않았다고 알리고 이어 가지 않는다', async () => {
    mark('login');
    await open('/login/google/complete?error=google_denied');
    expect(screen.getByText(/연결은 끊기지 않았어요/)).toBeVisible();
    expect(sessionStorage.getItem(GOOGLE_DISCONNECT_STORAGE_KEY)).toBeNull();
    expect(calls).toEqual([]);
  });

  it('표시가 없거나 10분이 지났으면 보통의 로그인 완료로 본다', async () => {
    mark('login', Math.floor(Date.now() / 1000) - 601);
    await open('/login/google/complete');
    expect(screen.getByText(/^로그인했어요/)).toBeVisible();
    expect(screen.queryByRole('button', { name: '연결 해제 계속하기' })).toBeNull();
  });

  it('이메일 이용자의 절차는 그대로이고 갱신을 부르지 않는다', async () => {
    session();
    await openReturn();
    expect(screen.getByLabelText('비밀번호')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Google|이 계정/ })).toBeNull();
    expect(calls).toEqual([]);
  });

  it('약관 화면에서 시작했으면 갱신 대신 약관 대기를 확인한다', async () => {
    session();
    mark('terms');
    await openReturn();
    expect(button('Google 계정 확인하기')).toBeVisible();
    expect(calls).toEqual([]);
  });
});
