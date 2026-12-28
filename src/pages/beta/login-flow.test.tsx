// RPL-446: 인증 스위치가 켜졌으므로(2026-12-18) 이 파일의 기존 계약 시험(꺼짐 경로: 3개 값 진입·기존 보관소·준비 중 문구)을
// 꺼짐으로 고정한다. 켜짐 경로는 devai-auth-flow.enabled.test.tsx·consent-entry.scope.test.ts가 따로 시험한다.
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import { LoginPage } from '@/pages/beta/LoginPage';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { clearAccessToken, getAccessToken, setAccessToken } from '@/lib/beta-api/session';

// 합성 값만 쓴다. 대상 URL은 LoginPage prop으로 주입하며 운영 상수(LOGIN_URL)는 null 그대로다.
const TARGET = `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/login`;
const TOKEN = 'synthetic-access-token-abc';
const PW = 'synthetic-pw-xyz';
const ENTRY_QUERY = `?clientId=client_1&interactionUid=uid-1&bindingHash=${'a'.repeat(64)}`;

function ConsentProbe() {
  const state = useLocation().state as { consentEntry?: unknown } | null;
  return <p data-testid="consent-probe">{JSON.stringify(state?.consentEntry ?? null)}</p>;
}

function renderLogin(path: string, props: Parameters<typeof LoginPage>[0] = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginPage {...props} />} />
        <Route path="/oauth/consent" element={<ConsentProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function okResponse() {
  return new Response(
    JSON.stringify({ status: 200, message: 'ok', data: { accessToken: TOKEN, refreshToken: 'r' } }),
    { status: 200 },
  );
}

function fill(userId = 'synthetic-id', password = PW) {
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: userId } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: password } });
}

function submit() {
  fireEvent.submit(screen.getByLabelText('이메일').closest('form')!);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  clearAccessToken();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

// 회귀 보호: 운영 OFF 상태.
describe('login flow: preparing (regression guard)', () => {
  it('keeps the submit disabled and sends zero requests with default props', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderLogin('/login');
    expect(screen.getByRole('button', { name: '로그인 준비 중' })).toBeDisabled();
    fill();
    submit();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
  });
});

// FAIL→PASS: 화면이 로그인 API와 연결되기 전 소스에서는 실패한다.
describe('login flow: submit and consent handoff', () => {
  it('on success keeps the token in memory only and hands the entry to the consent screen', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchSpy);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderLogin(`/login${ENTRY_QUERY}`, { submitTarget: TARGET });
    fill();
    submit();
    const probe = await screen.findByTestId('consent-probe');
    expect(JSON.parse(probe.textContent!)).toEqual({
      clientId: 'client_1',
      interactionUid: 'uid-1',
      bindingHash: 'a'.repeat(64),
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe(TOKEN);
    expect(setItem).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain(TOKEN);
    expect(window.location.href).not.toContain(TOKEN);
  });

  it('does not navigate when the entry is invalid, and guides the user to restart', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse()));
    renderLogin('/login?clientId=bad!&interactionUid=u&bindingHash=zz', { submitTarget: TARGET });
    fill();
    submit();
    expect(await screen.findByText(/로그인했어요/)).toBeVisible();
    expect(screen.queryByTestId('consent-probe')).toBeNull();
  });

  it('does not navigate without an entry and shows the existing guidance', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse()));
    renderLogin('/login', { submitTarget: TARGET });
    fill();
    submit();
    expect(await screen.findByText(/로그인했어요/)).toBeVisible();
    expect(screen.queryByTestId('consent-probe')).toBeNull();
  });

  it('sends one request for a double submit', async () => {
    let resolve!: (r: Response) => void;
    const fetchSpy = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    vi.stubGlobal('fetch', fetchSpy);
    renderLogin('/login', { submitTarget: TARGET });
    fill();
    submit();
    submit();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    resolve(okResponse());
    await screen.findByText(/로그인했어요/);
  });

  it.each([
    [400, '이메일과 비밀번호를 확인해 주세요.'],
    [401, '아이디·비밀번호가 맞지 않거나 이메일 인증이 완료되지 않았습니다.'],
    [500, '로그인을 처리하지 못했어요'],
    [503, '로그인을 처리하지 못했어요'],
  ])('shows the FE message for status %i and never the server message', async (status, text) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status, message: 'SERVER-INTERNAL-TEXT', data: null }), {
          status,
        }),
      ),
    );
    renderLogin('/login', { submitTarget: TARGET });
    fill();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(document.body.textContent).not.toContain('SERVER-INTERNAL-TEXT');
    expect(getAccessToken()).toBeNull();
    // 실패 시 입력은 유지된다(현행 UX).
    expect(screen.getByLabelText('이메일')).toHaveValue('synthetic-id');
  });

  it('drops a previous token when a new login attempt fails', async () => {
    setAccessToken('synthetic-previous-token');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: null }), { status: 401 })),
    );
    renderLogin('/login', { submitTarget: TARGET });
    fill();
    submit();
    await screen.findByRole('alert');
    expect(getAccessToken()).toBeNull();
  });

  it('shows the network state when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    renderLogin('/login', { submitTarget: TARGET });
    fill();
    submit();
    expect(await screen.findByText('요청을 처리하지 못했어요')).toBeVisible();
    expect(getAccessToken()).toBeNull();
  });

  it('treats a 200 with an empty accessToken as a failure, not a login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: 200, message: 'x', data: { accessToken: '' } }), {
          status: 200,
        }),
      ),
    );
    renderLogin(`/login${ENTRY_QUERY}`, { submitTarget: TARGET });
    fill();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('로그인을 처리하지 못했어요');
    await waitFor(() => expect(screen.queryByTestId('consent-probe')).toBeNull());
    expect(getAccessToken()).toBeNull();
  });

  it('keeps token and password out of console output', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse()));
    renderLogin(`/login${ENTRY_QUERY}`, { submitTarget: TARGET });
    fill();
    submit();
    await screen.findByTestId('consent-probe');
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toMatch(/synthetic/);
  });
});

describe('login flow: 이메일 칸과 예전 아이디', () => {
  it('이메일 모양의 값도 @ 검사 없이 그대로 보낸다', async () => {
    const fetchSpy = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchSpy);
    renderLogin('/login', { submitTarget: TARGET });
    fill('person@example.test');
    submit();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(fetchSpy.mock.calls[0])).toContain('person@example.test');
    expect(screen.queryByText(/이메일이 아니라/)).toBeNull();
  });

  it('@가 없는 예전 아이디도 그대로 보낸다', async () => {
    const fetchSpy = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchSpy);
    renderLogin('/login', { submitTarget: TARGET });
    fill('synthetic-id');
    submit();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
  });

  it('입력칸은 email 형식이고 아래에 예전 아이디 안내 한 줄이 있다', () => {
    renderLogin('/login', { submitTarget: TARGET });
    const input = screen.getByLabelText('이메일');
    expect(input).toHaveAttribute('type', 'email');
    expect(input).toHaveAttribute('autocomplete', 'username');
    expect(input.closest('form')).toHaveAttribute('novalidate');
    expect(screen.getByText('예전에 만든 아이디로도 로그인할 수 있어요.')).toBeVisible();
  });
});

describe('login flow: 빈 칸과 예전 아이디 안내의 연결', () => {
  it('예전 아이디 안내는 입력 칸과 연결되고, 빈 아이디는 칸으로 초점을 옮긴다', async () => {
    renderLogin('/login', { submitTarget: TARGET });
    const input = screen.getByLabelText('이메일');
    expect(input).toHaveAttribute('aria-describedby', 'login-id-note');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이메일 또는 아이디를 입력해 주세요.',
    );
    expect(input).toHaveAttribute('aria-describedby', 'login-id-note login-missing');
    expect(input).toHaveFocus();
  });
});
