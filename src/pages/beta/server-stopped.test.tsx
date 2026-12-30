// RPL-673: 웹은 기본 기능을 늘 보여 주고, 끄는 것은 서버가 한다. 서버가 기능을 멈췄을 때 화면이 맞는 안내를 하는지 기능별로 본다.
// 화면과 인증 클라이언트는 실제 구현이고 fetch와 최상위 이동만 가짜다. 모든 값은 합성이다.
const mocks = vi.hoisted(() => ({ assign: vi.fn() }));
vi.hoisted(() => vi.stubEnv('VITE_BETA_API_ORIGIN', 'https://api.devai.ranikunlabs.com'));
vi.mock('@/lib/beta-api/disconnect-browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-browser')>();
  return { ...actual, flowDeps: () => ({ ...actual.flowDeps(), assign: mocks.assign }) };
});

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { webSha256 } from '@/lib/legal-current';

const LEGAL_OK = {
  serverTime: '2026-12-30T08:00:00Z',
  terms: {
    version: '1.0',
    effectiveAt: '2026-01-01T00:00:00Z',
    sha256: webSha256('terms', '1.0') ?? '',
    reagree: false,
  },
  privacy: {
    version: '1.1',
    effectiveAt: '2026-01-01T00:00:00Z',
    sha256: webSha256('privacy', '1.1') ?? '',
  },
  upcoming: [],
};

type Reply = [number, unknown?];
let paths: string[] = [];
function server(replies: Record<string, Reply>) {
  paths = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = new URL(url).pathname.replace('/api/v1/auth/dev-ai', '');
      paths.push(path);
      const [status, body = {}] = replies[path] ?? [400];
      return new Response(JSON.stringify(body), { status });
    }),
  );
}
const open = (path: string) =>
  act(async () => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
      </MemoryRouter>,
    );
  });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
const main = () => document.querySelector('main')!;
const loginLink = () => screen.getByRole('link', { name: '로그인 화면으로' });

beforeEach(() => {
  mocks.assign.mockReset();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('서버가 신규 가입을 멈췄을 때(503)', () => {
  const STOPPED: Reply = [503, { error: 'temporarily_unavailable' }];

  it('가입 화면은 지금 가입할 수 없다고 알리고 입력을 남긴다', async () => {
    server({ '/signup': STOPPED, '/legal/current': [200, LEGAL_OK] });
    await open('/beta/signup');
    type('이메일', 'synthetic@example.test');
    type('비밀번호', 'synthetic-pw-123');
    type('비밀번호 확인', 'synthetic-pw-123');
    screen.getAllByRole('checkbox').forEach((box) => fireEvent.click(box));
    await press('가입하기');
    expect(screen.getByRole('alert')).toHaveTextContent('지금은 가입을 처리할 수 없어요');
    expect(screen.getByLabelText('이메일')).toHaveValue('synthetic@example.test');
    expect(screen.getByRole('button', { name: '가입하기' })).toBeEnabled();
    expect(paths).toEqual(['/legal/current', '/signup']);
  });

  it('예전 인증 화면의 재발송은 이미 받은 번호와 문의처를 함께 알린다', async () => {
    server({ '/email-verification/request': STOPPED });
    await open('/beta/verify-email');
    type('아이디', 'synthetic01');
    await press('인증번호 다시 받기');
    expect(main()).toHaveTextContent('새 인증번호 요청을 처리하지 못했어요');
    expect(main()).toHaveTextContent('이미 받은 인증번호가 있으면 위에 입력해 주세요');
    expect(main()).toHaveTextContent('support@ranikunlabs.com');
    expect(main()).not.toHaveTextContent('접수했어요');
    expect(screen.getByRole('button', { name: '인증하기' })).toBeEnabled();
  });
});

describe('서버가 비밀번호 재설정을 멈췄을 때', () => {
  it.each([404, 503])(
    '%i이면 메일을 보냈다고 하지 않고 로그인으로 돌아갈 길을 남긴다',
    async (s) => {
      server({ '/password-reset/request': [s] });
      await open('/password-reset');
      type('이메일', 'synthetic@example.test');
      await press('재설정 코드 받기');
      expect(screen.getByRole('alert')).toHaveTextContent('지금은 처리할 수 없어요');
      expect(main()).not.toHaveTextContent('메일을 보냈어요');
      expect(main().querySelector('a[href="/login"]')).not.toBeNull();
      expect(paths).toEqual(['/password-reset/request']);
    },
  );

  it.each([404, 503])(
    '코드를 받은 뒤 %i이면 바뀌었다고도, 코드가 틀렸다고도 하지 않는다',
    async (s) => {
      server({ '/password-reset/request': [202], '/password-reset/confirm': [s] });
      await open('/password-reset');
      type('이메일', 'synthetic@example.test');
      await press('재설정 코드 받기');
      type('재설정 코드 6자리', '123456');
      type('새 비밀번호', 'synthetic-new-123');
      type('새 비밀번호 확인', 'synthetic-new-123');
      await press('비밀번호 바꾸기');
      expect(screen.getByRole('alert')).toHaveTextContent('지금은 처리할 수 없어요');
      expect(main()).not.toHaveTextContent('비밀번호를 바꿨어요');
      expect(main()).not.toHaveTextContent('코드가 맞지 않거나');
    },
  );
});

describe('서버가 연결 해제를 멈췄을 때', () => {
  async function disconnect(status: number) {
    server({
      '/session/login': [200, { accessToken: 'synthetic-access' }],
      '/disconnect/handoff': [status],
    });
    sessionStorage.setItem(
      'omai.disconnect.session',
      JSON.stringify({ disconnectKey: 'key-1', startedAt: Math.floor(Date.now() / 1000) }),
    );
    window.history.replaceState(
      null,
      '',
      `/oauth/disconnect#interactionUid=uid-1&bindingHash=${'a'.repeat(64)}`,
    );
    await open('/oauth/disconnect');
    type('이메일', 'synthetic@example.test');
    type('비밀번호', 'synthetic-pw-123');
    await act(async () => {
      fireEvent.submit(screen.getByLabelText('이메일').closest('form')!);
    });
    expect(paths).toContain('/disconnect/handoff');
    expect(mocks.assign).not.toHaveBeenCalled();
    expect(main()).not.toHaveTextContent(/끊었어요|끊겼어요|완료/);
  }

  it('404이면 다시 하라고 하지 않고 지금은 끊을 수 없다고 알린다', async () => {
    await disconnect(404);
    expect(main()).toHaveTextContent('지금은 연결 해제를 시작할 수 없어요.');
    expect(main()).not.toHaveTextContent('다시 시도해 주세요');
    expect(screen.getByRole('link', { name: '연결 관리로 돌아가기' })).toHaveAttribute(
      'href',
      '/connect#disconnect',
    );
  });

  it('503이면 끝났다고 하지 않고, 누를 때만 다시 시작한다', async () => {
    await disconnect(503);
    expect(main()).toHaveTextContent('진행 중이에요. 버튼을 누르면 처음부터 다시 시작해요.');
    expect(screen.getByRole('button', { name: '다시 시작' })).toBeEnabled();
  });
});

describe('서버가 Google을 멈췄을 때', () => {
  // 서버는 새 코드를 만들지 않고 기존 실패 복귀(error=general_error)를 쓴다. 동의 진입값이 함께 올 수도 있다.
  const ENTRY = `clientId=client_1&interactionUid=uid-1&bindingHash=${'b'.repeat(64)}&scope=docs%3Aread`;
  it.each(['error=general_error', `${ENTRY}&error=general_error`])(
    '완료 화면(%s)은 멈췄을 수 있다고 알리고 이메일 로그인으로 돌아갈 길을 준다',
    async (query) => {
      server({});
      await open(`/login/google/complete?${query}`);
      expect(screen.getByRole('alert')).toHaveTextContent('Google 로그인을 마치지 못했어요');
      expect(main()).toHaveTextContent('Google 로그인이 잠시 멈췄거나');
      expect(main()).toHaveTextContent('이메일과 비밀번호로 로그인할 수 있어요');
      expect(main()).not.toHaveTextContent('general_error');
      expect(loginLink()).toHaveAttribute('href', '/login');
      expect(paths).toEqual([]);
      await act(async () => {
        fireEvent.click(loginLink());
      });
      expect(screen.getByLabelText('이메일')).toBeEnabled();
      expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled();
    },
  );

  it.each([404, 503])('가입 확인 화면의 조회가 %i이면 가입됐다고 하지 않는다', async (status) => {
    server({ '/google/signup': [status] });
    await open('/login/google/confirm?result=signup_confirm');
    expect(paths).toEqual(['/google/signup']);
    expect(main()).not.toHaveTextContent('로그인했어요');
    expect(main().querySelector('a[href="/login"]')).not.toBeNull();
  });
});
