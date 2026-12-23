// RPL-627: 비밀번호 로그인 실패 안내를 하나로 통일한다. 로그인 화면과 연결 해제 화면의 재로그인을 함께 시험한다. 모든 값은 합성 데이터다.
vi.mock('@/lib/devai-auth', async () => {
  const { createDevAiAuthClient } = await import('@/lib/devai-auth/client');
  const { APPROVED_BETA_API_ORIGIN } = await import('@/lib/beta-api/origin');
  const { DEVAI_AUTH_PATHS } = await import('@/constants/devai-auth');
  return {
    devAiAuth: createDevAiAuthClient({
      origin: APPROVED_BETA_API_ORIGIN,
      enabled: true,
      paths: DEVAI_AUTH_PATHS,
    }),
  };
});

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

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';

import { DisconnectReturnPage } from '@/pages/beta/DisconnectReturnPage';
import { EmailVerificationPage } from '@/pages/beta/EmailVerificationPage';
import { LoginPage } from '@/pages/beta/LoginPage';

const MESSAGE = '아이디·비밀번호가 맞지 않거나 이메일 인증이 완료되지 않았습니다.';
const LINK = '이메일 인증을 아직 마치지 않았나요?';
const LOGIN_ID = 'synthetic01';
const PASSWORD = 'synthetic-pw-123';
const SESSION_KEY = 'omai.disconnect.session';

const SCREENS = [
  ['로그인 화면', '/login'],
  ['연결 해제 재로그인', '/oauth/disconnect'],
] as const;

const json =
  (status: number, body: unknown = {}) =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

const CREDENTIAL_FAILURES: [string, () => Promise<Response>][] = [
  ['401', json(401, { error: 'UNAUTHENTICATED' })],
  ['403 error 필드', json(403, { error: 'DEV_AI_NOT_GRANTED' })],
  ['403 code 필드', json(403, { code: 'DEV_AI_NOT_GRANTED' })],
];

function VerifyProbe() {
  const location = useLocation();
  return (
    <>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
      <EmailVerificationPage submitTarget="synthetic-target" />
    </>
  );
}

function open(path: string, respond: () => Promise<Response>) {
  const fetchSpy = vi.fn(respond);
  // `/login`을 열 때의 남은 로그인 확인은 거절하고, 시험할 로그인 요청만 센다.
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    url.endsWith('/session/refresh')
      ? json(400)()
      : (fetchSpy as (...args: unknown[]) => Promise<Response>)(url, init),
  );
  if (path === '/oauth/disconnect') {
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ disconnectKey: 'key-1', startedAt: Math.floor(Date.now() / 1000) }),
    );
  }
  const hash =
    path === '/oauth/disconnect' ? `#interactionUid=uid-1&bindingHash=${'a'.repeat(64)}` : '';
  window.history.replaceState(null, '', path + hash);
  const view = render(
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/oauth/disconnect" element={<DisconnectReturnPage />} />
        <Route path="/beta/verify-email" element={<VerifyProbe />} />
      </Routes>
    </BrowserRouter>,
  );
  return { ...view, fetchSpy };
}

function login(loginId = LOGIN_ID) {
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: loginId } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: PASSWORD } });
  fireEvent.submit(screen.getByLabelText('아이디').closest('form')!);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe.each(SCREENS)('%s: 로그인 실패 안내', (_name, path) => {
  it('401과 403 DEV_AI_NOT_GRANTED의 화면이 같다', async () => {
    const rendered: string[] = [];
    for (const [, respond] of CREDENTIAL_FAILURES) {
      const { container } = open(path, respond);
      login();
      const message = await screen.findByText(MESSAGE);
      expect(message).toHaveAttribute('role', path === '/login' ? 'alert' : 'status');
      expect(screen.getByRole('link', { name: LINK })).toBeVisible();
      // useId 등 렌더마다 바뀌는 값이 없으므로 마크업 전체를 비교한다.
      rendered.push(container.innerHTML);
      cleanup();
    }
    expect(rendered[1]).toBe(rendered[0]);
    expect(rendered[2]).toBe(rendered[0]);
  });

  it('인증 링크는 입력한 아이디를 state로만 넘기고 주소·저장소·콘솔에 남기지 않는다', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const { fetchSpy } = open(path, json(401));
    setItem.mockClear();
    login(` ${LOGIN_ID} `);
    const link = await screen.findByRole('link', { name: LINK });
    expect(link).toHaveAttribute('href', '/beta/verify-email');
    fireEvent.click(link);
    expect(JSON.parse((await screen.findByTestId('state')).textContent!)).toEqual({
      loginId: LOGIN_ID,
    });
    // 받은 아이디를 미리 채워 보여 주고, 화면 진입만으로 요청을 보내지 않는다.
    expect(screen.getByLabelText('아이디')).toHaveValue(LOGIN_ID);
    expect(screen.getByRole('button', { name: '인증번호 다시 받기' })).toBeEnabled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/beta/verify-email',
    );
    expect(setItem).not.toHaveBeenCalled();
    expect(JSON.stringify(window.history.state)).not.toContain(PASSWORD);
    for (const spy of consoles) expect(JSON.stringify(spy.mock.calls)).not.toContain(LOGIN_ID);
  });

  it('실패 뒤 아이디를 고치면 고친 값을 넘긴다', async () => {
    open(path, json(401));
    login();
    const link = await screen.findByRole('link', { name: LINK });
    fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'synthetic02' } });
    fireEvent.click(link);
    expect(await screen.findByTestId('state')).toHaveTextContent('{"loginId":"synthetic02"}');
  });

  it('아이디 형식이 아닌 입력은 state에 넣지 않고 인증 화면에서 새로 입력받는다', async () => {
    open(path, json(401));
    login('someone@example.test');
    fireEvent.click(await screen.findByRole('link', { name: LINK }));
    expect(await screen.findByTestId('state')).toHaveTextContent('null');
    expect(JSON.stringify(window.history.state)).not.toContain('someone');
    expect(screen.getByLabelText('아이디')).toHaveValue('');
  });

  it('로그인 요청 본문은 입력한 아이디와 비밀번호를 각 필드에 그대로 담는다', async () => {
    const { fetchSpy } = open(path, json(401));
    login();
    await screen.findByText(MESSAGE);
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ loginId: LOGIN_ID, password: PASSWORD });
  });

  it('로그인 전에는 실패 안내와 인증 링크가 없다', () => {
    open(path, json(401));
    expect(screen.queryByText(MESSAGE)).toBeNull();
    expect(screen.queryByRole('link', { name: LINK })).toBeNull();
  });
});

const offline = () => Promise.reject(new TypeError('offline'));

describe('다른 실패 안내는 그대로이고 인증 링크는 똑같이 보인다', () => {
  it.each([
    ['/login', '429', json(429), /^요청이 많아 잠시 제한됐어요\. 잠시 뒤/],
    ['/login', '503', json(503), '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.'],
    ['/login', '네트워크 오류', offline, '요청을 처리하지 못했어요'],
    [
      '/login',
      '그 밖의 403',
      json(403, { error: 'CSRF_INVALID' }),
      '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    ],
    ['/oauth/disconnect', '429', json(429), /^요청이 많아 잠시 제한됐어요\. 잠시 뒤/],
    ['/oauth/disconnect', '503', json(503), '진행 중이에요. 잠시 후 로그인부터 다시 해 주세요.'],
    [
      '/oauth/disconnect',
      '네트워크 오류',
      offline,
      '요청을 처리하지 못했어요. 다시 시도해 주세요.',
    ],
    [
      '/oauth/disconnect',
      '그 밖의 403',
      json(403, { error: 'CSRF_INVALID' }),
      '요청을 처리하지 못했어요. 다시 시도해 주세요.',
    ],
  ])('%s %s', async (path, _name, respond, text) => {
    open(path, respond);
    login();
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.queryByText(MESSAGE)).toBeNull();
    expect(screen.getByRole('link', { name: LINK })).toBeVisible();
  });
});
