// RPL-519: 로그인된 사람이 보는 화면, 메뉴, 로그아웃. 실제 클라이언트를 쓰고 fetch만 가짜다. 모든 값은 합성이다.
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

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { BrowserRouter, MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { restoreQuietly } from '@/lib/beta-api/signed-in';
import { devAiAuth } from '@/lib/devai-auth';
import { installWebLocks, removeWebLocks } from '@/test/web-locks.testhelper';

type Reply = () => Response | Promise<Response>;
const reply =
  (status: number, body: unknown = {}): Reply =>
  () =>
    new Response(JSON.stringify(body), { status });
const SIGNED_IN = reply(200, { accessToken: 'synthetic-access' });
const ENTRY = `clientId=c1&interactionUid=u1&bindingHash=${'f'.repeat(64)}&scope=mcp:read`;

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
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const menu = () =>
  screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('a[href="/login"]')
    ?.textContent ?? null;
const signupInMenu = () =>
  screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('a[href="/beta/signup"]')
    ?.textContent ?? null;
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: string, value: string, inputType?: string) =>
  fireEvent.input(field(name), { target: { value }, inputType });
const press = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
  await settle();
};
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
  // Web Locks가 있는 브라우저를 흉내 낸다(RPL-446 E-01).
  installWebLocks();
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
  // 모듈에 남은 로그인 상태를 다음 시험에 넘기지 않는다.
  replies.logout = reply(200);
  await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
  // 화면 밖의 직접 로그인도 이 탭이 본 로그인으로 친다(로그아웃 표식을 지운다).
  await restoreQuietly();
  await devAiAuth.logout();
  vi.unstubAllGlobals();
  removeWebLocks();
  localStorage.clear();
  sessionStorage.clear();
});

function expectSignedIn() {
  expect(heading()).toBe('로그인했어요');
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  expect(screen.getByRole('link', { name: 'Claude에 연결하기' })).toHaveAttribute(
    'href',
    '/connect',
  );
  expect(screen.getByRole('link', { name: '사용 가이드 보기' })).toHaveAttribute('href', '/guide');
  expect(screen.getByRole('button', { name: '로그아웃' })).toBeEnabled();
  expect(screen.queryByLabelText('이메일')).toBeNull();
  expect(menu()).toBe('내 계정');
}

describe('로그인된 화면', () => {
  it('아이디 로그인이 끝나면 입력칸 대신 다음 할 일을 보인다', async () => {
    await open('/login');
    expect(menu()).toBeNull();
    expect(calls).toEqual(['refresh']);
    type('이메일', 'synthetic01', 'insertText');
    type('비밀번호', 'synthetic-pw', 'insertText');
    await press('로그인');
    expectSignedIn();
    expect(screen.getByText(/^synt\*\*\*\* 계정이에요/)).toBeVisible();
    expect(document.body.innerHTML).not.toContain('synthetic01');
    expect(calls).toEqual(['refresh', 'login']);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).toBe('[{},{}]');
  });

  it('Google 로그인을 마치면 같은 화면을 보인다', async () => {
    replies.refresh = reply(200, {
      accessToken: 'synthetic-access',
      maskedEmail: 's***@example.test',
    });
    await open('/login/google/complete');
    expectSignedIn();
    expect(screen.getByText(/^s\*\*\*@example\.test 계정이에요/)).toBeVisible();
    expect(calls).toEqual(['refresh']);
  });

  it('로그인이 남은 채 새로 열면 한 번만 확인해 같은 화면을 보인다', async () => {
    replies.refresh = SIGNED_IN;
    await open('/login');
    expectSignedIn();
    // 아는 계정 표시가 없으면 지어내지 않는다.
    expect(screen.queryByText(/계정이에요/)).toBeNull();
    expect(calls).toEqual(['refresh']);
  });

  it('같은 탭에서 이미 로그인했으면 다시 묻지 않고, 다른 화면의 메뉴도 바뀐다', async () => {
    await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    calls = [];
    await open('/guide');
    expect(menu()).toBe('내 계정');
    fireEvent.click(screen.getByRole('link', { name: '내 계정' }));
    await settle();
    expectSignedIn();
    expect(calls).toEqual([]);
  });

  it.each([
    ['인증 거부', reply(400)],
    ['401', reply(401)],
    ['요청 과다', reply(429)],
    ['서버 장애', reply(503)],
    ['네트워크 오류', () => Promise.reject(new TypeError('synthetic'))],
  ])('확인하지 못하면(%s) 말없이 로그인 화면을 둔다', async (_name, refresh) => {
    replies.refresh = refresh;
    await open('/login');
    expect(heading()).toBe('로그인');
    expect(field('이메일')).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(menu()).toBeNull();
    expect(calls).toEqual(['refresh']);
  });

  it.each([`/login?${ENTRY}`, '/login?clientId=c1'])(
    '연결 요청이 있으면 확인하지 않고 지금 화면을 둔다: %s',
    async (path) => {
      replies.refresh = SIGNED_IN;
      await open(path);
      expect(field('이메일')).toBeEnabled();
      expect(calls).toEqual([]);
    },
  );

  it('같은 탭에서 로그인했어도 연결 요청이 있으면 입력칸을 그대로 둔다', async () => {
    await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    await open(`/login?${ENTRY}`);
    expect(field('이메일')).toBeEnabled();
    expect(screen.queryByText(/이미 로그인돼 있어요/)).toBeNull();
  });

  // RPL-446: 홈·연결·가이드는 직접 열어도 남은 로그인을 한 번 확인한다(예전 기대값은 '확인하지 않음'이었다).
  // 로그인이 없으면 로그인 메뉴가 그대로 보이고, 가입·재설정 같은 제외 화면은 여전히 확인하지 않는다.
  it('허용 공개 화면은 각각 한 번 확인하고, 로그인이 없으면 로그인 메뉴를 보인다', async () => {
    for (const path of ['/', '/guide', '/connect']) {
      calls = [];
      await open(path);
      expect(menu()).toBe('로그인');
      expect(calls).toEqual(['refresh']);
      cleanup();
    }
  });
});

describe('헤더에는 회원가입이 없다', () => {
  it('로그인과 로그아웃에 관계없이 헤더 메뉴에 회원가입이 나오지 않는다', async () => {
    await open('/guide');
    expect(signupInMenu()).toBeNull();
    await act(async () => {
      await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    });
    expect(signupInMenu()).toBeNull();
    expect(menu()).toBe('내 계정');
    fireEvent.click(screen.getByRole('link', { name: '내 계정' }));
    await settle();
    replies.logout = reply(503);
    await press('로그아웃');
    expect(signupInMenu()).toBeNull();
    replies.logout = reply(200);
    await press('로그아웃');
    expect(signupInMenu()).toBeNull();
    expect(menu()).toBeNull();
  });
});

describe('확인하는 동안의 입력', () => {
  it('친 값을 지우지 않고, 누르면 로그인된 화면으로 간다', async () => {
    const release = hold('refresh');
    await open('/login');
    expect(field('이메일')).toBeEnabled();
    type('이메일', 'other', 'insertText');
    await release(200, { accessToken: 'synthetic-access' });
    expect(field('이메일')).toHaveValue('other');
    expect(screen.getByText(/이미 로그인돼 있어요/)).toBeVisible();
    await press('지금 계정으로 계속하기');
    expectSignedIn();
  });

  it('비밀번호 관리자가 채운 값은 친 것으로 보지 않는다', async () => {
    const release = hold('refresh');
    await open('/login');
    type('이메일', 'synthetic01');
    type('비밀번호', 'synthetic-pw', 'insertReplacementText');
    await release(200, { accessToken: 'synthetic-access' });
    expectSignedIn();
  });

  it('제출은 확인이 끝난 뒤에 보내고, 확인 결과가 제출을 끊지 않는다', async () => {
    const release = hold('refresh');
    replies.login = reply(401);
    await open('/login');
    type('이메일', 'other-user');
    type('비밀번호', 'synthetic-pw');
    await press('로그인');
    expect(screen.getByRole('button', { name: '확인 중' })).toBeDisabled();
    expect(calls).toEqual(['refresh']);
    await release(200, { accessToken: 'synthetic-access' });
    expect(calls).toEqual(['refresh', 'login']);
    expect(field('이메일')).toHaveValue('other-user');
    expect(screen.getByRole('alert')).toHaveTextContent('아이디·비밀번호가 맞지 않거나');
  });
});

describe('같은 화면 안의 이동', () => {
  // 브라우저가 `#`만 바꾼 이동. 앞뒤 이동과 같은 알림이 온다.
  const jump = async (path: string) => {
    await act(async () => {
      window.history.pushState(null, '', path);
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });
    await settle();
  };
  const clickMenu = async (name: string) => {
    fireEvent.click(screen.getByRole('link', { name }));
    await settle();
  };
  beforeEach(async () => {
    window.history.replaceState(null, '', '/guide');
    await act(async () => {
      render(
        <BrowserRouter>
          <AppRouter />
        </BrowserRouter>,
      );
    });
  });
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('본문으로 건너뛰어도 친 값을 지우지 않고 다시 확인하지 않는다', async () => {
    // RPL-446: 처음 열린 /guide가 남은 로그인을 한 번 확인하고(새 동작), 이어서 /login이 자체로 한 번 확인한다(기존 동작).
    await clickMenu('로그인');
    expect(calls).toEqual(['refresh', 'refresh']);
    type('이메일', 'synthetic01', 'insertText');
    await jump('/login#beta-main');
    expect(field('이메일')).toHaveValue('synthetic01');
    await jump('/login');
    expect(field('이메일')).toHaveValue('synthetic01');
    // 같은 화면 안의 이동은 다시 확인하지 않는다.
    expect(calls).toEqual(['refresh', 'refresh']);
  });

  it('본문으로 건너뛴 뒤 로그아웃해도 메뉴와 다시 로그인으로 처음부터 시작한다', async () => {
    for (const name of ['로그인', '다시 로그인']) {
      await act(async () => {
        await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
      });
      await clickMenu('내 계정');
      await jump('/login#beta-main');
      await press('로그아웃');
      expect(heading()).toBe('로그아웃했어요');
      if (name === '로그인') await jump('/guide');
      await clickMenu(name);
      expect(field('이메일')).toHaveValue('');
    }
  });
});

describe('로그아웃', () => {
  async function openSignedIn() {
    await devAiAuth.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    await open('/login');
    calls = [];
  }

  it('서버가 확인하면 알리고, 연결된 Claude는 그대로라고 말한다', async () => {
    await openSignedIn();
    expect(screen.getByText(/로그아웃해도 연결된 Claude는 끊기지 않아요/)).toBeVisible();
    expect(screen.getByRole('link', { name: '연결 해제 방법 보기' })).toHaveAttribute(
      'href',
      '/connect#disconnect',
    );
    await press('로그아웃');
    expect(heading()).toBe('로그아웃했어요');
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    expect(menu()).toBeNull();
    expect(calls).toEqual(['logout']);
    fireEvent.click(screen.getByRole('link', { name: '다시 로그인' }));
    await settle();
    expect(field('이메일')).toHaveValue('');
  });

  it('실패한 뒤 다시 누르는 동안에도 실패 제목을 유지하고, 결과가 나오면 바꾼다', async () => {
    await openSignedIn();
    replies.logout = reply(503);
    await press('로그아웃');
    expect(heading()).toBe('로그아웃하지 못했어요');
    const release = hold('logout');
    await press('로그아웃');
    expect(heading()).toBe('로그아웃하지 못했어요');
    await release(200);
    expect(heading()).toBe('로그아웃했어요');
  });

  it('응답을 기다리는 동안 한 번만 보내고 로그아웃됐다고 말하지 않는다', async () => {
    await openSignedIn();
    const release = hold('logout');
    await press('로그아웃');
    expect(screen.getByRole('button', { name: '로그아웃하는 중' })).toBeDisabled();
    expect(menu()).toBe('내 계정');
    expect(screen.queryByText('로그아웃했어요')).toBeNull();
    await release(200);
    expect(heading()).toBe('로그아웃했어요');
    expect(calls).toEqual(['logout']);
  });

  it.each([
    ['서버 장애', reply(503)],
    ['거절', reply(403)],
    ['네트워크 오류', () => Promise.reject(new TypeError('synthetic'))],
  ])('실패하면(%s) 로그인된 채로 두고 다시 누르게 한다', async (_name, logout) => {
    await openSignedIn();
    replies.logout = logout;
    await press('로그아웃');
    // 실패 상태에서만 제목이 바뀌고, 안내는 로그아웃 버튼 바로 아래 alert로 남는다.
    expect(heading()).toBe('로그아웃하지 못했어요');
    expect(screen.getByRole('alert')).toHaveTextContent('로그아웃하지 못했어요');
    expect(menu()).toBe('내 계정');
    // 다시 열어도 로그아웃된 것처럼 보이지 않는다.
    fireEvent.click(screen.getByRole('link', { name: '내 계정' }));
    await settle();
    expectSignedIn();
    expect(calls).toEqual(['logout']);
    replies.logout = reply(200);
    await press('로그아웃');
    expect(heading()).toBe('로그아웃했어요');
    expect(menu()).toBeNull();
  });
});

// RPL-446 E-02 잔여 틈: 로그인 요청이 진행 중일 때 허용 화면으로 옮겨도 복원이 끼어들지 않는다.
describe('로그인 요청 진행 중 복원 차단', () => {
  it('로그인 요청을 멈춰 둔 채 허용 화면으로 가도 갱신을 보내지 않고, 로그인이 끝나면 로그인 상태가 유지된다', async () => {
    replies.refresh = reply(400, {});
    const releaseLogin = hold('login');
    await open('/login');
    type('이메일', 'synthetic01', 'insertText');
    type('비밀번호', 'synthetic-pw', 'insertText');
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await settle();
    expect(calls).toContain('login');
    cleanup();
    const refreshBefore = calls.filter((p) => p === 'refresh').length;
    await open('/guide');
    expect(calls.filter((p) => p === 'refresh').length).toBe(refreshBefore);
    await settle();
    expect(calls.filter((p) => p === 'refresh').length).toBe(refreshBefore);
    await releaseLogin(200, { accessToken: 'synthetic-access-new' });
    expect(devAiAuth.getAccessToken()).toBe('synthetic-access-new');
    expect(menu()).toBe('내 계정');
    // 다음 시험이 멈춘 응답을 기다리지 않도록 되돌린다.
    replies.login = SIGNED_IN;
  });

  it('로그인 실패로 끝나도 진행 표시가 0으로 돌아가 다음 허용 화면에서 복원이 된다', async () => {
    replies.refresh = reply(400, {});
    replies.login = reply(401, {});
    await open('/login');
    type('이메일', 'synthetic01', 'insertText');
    type('비밀번호', 'wrong-pw', 'insertText');
    await press('로그인');
    cleanup();
    replies.refresh = SIGNED_IN;
    const refreshBefore = calls.filter((p) => p === 'refresh').length;
    await open('/connect');
    expect(calls.filter((p) => p === 'refresh').length).toBe(refreshBefore + 1);
    expect(menu()).toBe('내 계정');
  });

  it('옛 복원이 늦게 끝나도 그 뒤 로그인 결과를 덮지 않는다', async () => {
    replies.refresh = reply(400, {});
    replies.login = reply(200, { accessToken: 'synthetic-access-new' });
    const releaseOld = hold('refresh');
    await open('/guide');
    expect(calls).toContain('refresh');
    cleanup();
    await open('/login');
    type('이메일', 'synthetic01', 'insertText');
    type('비밀번호', 'synthetic-pw', 'insertText');
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await settle();
    await releaseOld(200, { accessToken: 'synthetic-access-old' });
    await settle();
    expect(devAiAuth.getAccessToken()).toBe('synthetic-access-new');
    replies.refresh = reply(400, {});
  });
});
