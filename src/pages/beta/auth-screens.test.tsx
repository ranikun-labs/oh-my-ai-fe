// RPL-446: 인증 스위치가 켜졌으므로(2026-12-18) 이 파일의 기존 계약 시험(꺼짐 경로: 3개 값 진입·기존 보관소·준비 중 문구)을
// 꺼짐으로 고정한다. 켜짐 경로는 devai-auth-flow.enabled.test.tsx·consent-entry.scope.test.ts가 따로 시험한다.
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

// 허용 화면의 "직접 끊을 수 있어요"는 해제 기능을 켠 빌드에서만 나온다. 두 빌드를 시험마다 고른다.
const disconnect = vi.hoisted(() => ({ ready: false }));
vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>()),
  isDisconnectReady: () => disconnect.ready,
}));

import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { AuthStatusGuidance, type AuthStatusKind } from '@/components/beta/AuthStatusGuidance';
import type { SubmitFn, SubmitOutcome } from '@/components/beta/useGatedSubmit';
import { LoginPage } from '@/pages/beta/LoginPage';
import { OAuthConsentPage, type VerifiedConsentRequest } from '@/pages/beta/OAuthPages';
import { createConsentApi } from '@/lib/beta-api/consent';
import { SignupPage } from '@/pages/beta/SignupPage';

// 모든 값은 합성 데이터다. 실제 주소·계정·토큰을 쓰지 않는다.
const SYNTHETIC_TARGET = 'https://synthetic.example.test/auth';
const SYNTHETIC_EMAIL = 'synthetic01'; // 예전 아이디 형식의 로그인 입력(서버로 그대로 보낸다)
const SYNTHETIC_PASSWORD = 'synthetic-pw-123';
const SYNTHETIC_TOKEN = 'synthetic-ticket-xyz';

function deferredSubmit(): {
  submit: ReturnType<typeof vi.fn<SubmitFn<unknown>>>;
  resolve: (outcome: SubmitOutcome) => void;
} {
  let resolve!: (outcome: SubmitOutcome) => void;
  const submit = vi.fn<SubmitFn<unknown>>(
    () =>
      new Promise<SubmitOutcome>((done) => {
        resolve = done;
      }),
  );
  return { submit, resolve: (outcome) => resolve(outcome) };
}

function renderWithRouter(ui: ReactElement, path = '/') {
  return render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
}

function storageSnapshot() {
  return {
    local: window.localStorage.length,
    session: window.sessionStorage.length,
  };
}

describe('auth screens: shared state', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the login form and its submit button disabled while the target is null', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderWithRouter(<LoginPage submitTarget={null} />, '/login');
    const button = screen.getByRole('button', { name: '로그인 준비 중' });
    expect(button).toBeDisabled();
    expect(screen.getByText(/연결 주소가 아직 정해지지 않아서/)).toBeVisible();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('/login form', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function fillLogin() {
    fireEvent.change(screen.getByLabelText('이메일'), { target: { value: SYNTHETIC_EMAIL } });
    fireEvent.change(screen.getByLabelText('비밀번호'), {
      target: { value: SYNTHETIC_PASSWORD },
    });
  }

  it('sends zero requests when the target is null, even if a submit function is passed', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(<LoginPage submitTarget={null} submit={submit} />, '/login');
    fillLogin();
    fireEvent.submit(screen.getByRole('button', { name: '로그인 준비 중' }).closest('form')!);
    expect(submit).toHaveBeenCalledTimes(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('blocks a second submit while the first one is in flight', async () => {
    const { submit, resolve } = deferredSubmit();
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={submit} />, '/login');
    fillLogin();
    const form = screen.getByRole('button', { name: '로그인' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '확인 중' })).toBeDisabled();
    resolve('failed');
    await waitFor(() => expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled());
  });

  it('shows a failure message and never a success message', async () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={submit} />, '/login');
    fillLogin();
    fireEvent.submit(screen.getByRole('button', { name: '로그인' }).closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '아이디·비밀번호가 맞지 않거나 이메일 인증이 완료되지 않았습니다.',
    );
    expect(document.body.textContent).not.toMatch(/로그인되었|성공|환영/);
  });

  it('shows the expired state with its one next action', async () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('expired');
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={submit} />, '/login');
    fillLogin();
    fireEvent.submit(screen.getByRole('button', { name: '로그인' }).closest('form')!);
    expect(await screen.findByText('로그인 시간이 지났어요')).toBeVisible();
    expect(screen.getByText('다음 행동: 다시 로그인해 주세요.')).toBeVisible();
  });

  it('shows the network state when the submit function throws', async () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockRejectedValue(new Error('offline'));
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={submit} />, '/login');
    fillLogin();
    fireEvent.submit(screen.getByRole('button', { name: '로그인' }).closest('form')!);
    expect(await screen.findByText('요청을 처리하지 못했어요')).toBeVisible();
  });

  it('asks for the missing field and sends nothing when the email is empty', () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={submit} />, '/login');
    fireEvent.change(screen.getByLabelText('비밀번호'), {
      target: { value: SYNTHETIC_PASSWORD },
    });
    fireEvent.submit(screen.getByRole('button', { name: '로그인' }).closest('form')!);
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('이메일 또는 아이디를 입력해 주세요.');
    const email = screen.getByLabelText('이메일');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAttribute('aria-describedby', 'login-id-note login-missing');
  });

  it('keeps the credentials out of the URL and both storages', async () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={submit} />, '/login');
    const before = storageSnapshot();
    fillLogin();
    fireEvent.submit(screen.getByRole('button', { name: '로그인' }).closest('form')!);
    await screen.findByRole('alert');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
    expect(window.location.href).not.toContain(SYNTHETIC_PASSWORD);
    expect(storageSnapshot()).toEqual(before);
  });
});

describe('/beta/signup form', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/beta/signup');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks only for two password fields, with no email or name field', () => {
    renderWithRouter(<SignupPage submitTarget={null} />, '/beta/signup');
    expect(screen.getByLabelText('비밀번호')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('비밀번호 확인')).toHaveAttribute('type', 'password');
    expect(screen.queryByLabelText('이메일')).toBeNull();
    expect(screen.queryByLabelText('이름')).toBeNull();
  });

  it('sends zero requests while the target is null, and checks the match first', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(<SignupPage submitTarget={null} submit={submit} />, '/beta/signup');
    fireEvent.change(screen.getByLabelText('비밀번호'), {
      target: { value: SYNTHETIC_PASSWORD },
    });
    fireEvent.change(screen.getByLabelText('비밀번호 확인'), { target: { value: 'different' } });
    fireEvent.submit(screen.getByRole('button', { name: '가입 준비 중' }).closest('form')!);
    expect(submit).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    const confirm = screen.getByLabelText('비밀번호 확인');
    expect(confirm).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('비밀번호가 서로 달라요');
  });

  it('submits once when the two passwords match and the target exists', () => {
    const { submit } = deferredSubmit();
    renderWithRouter(
      <SignupPage submitTarget={SYNTHETIC_TARGET} submit={submit} />,
      '/beta/signup',
    );
    fireEvent.change(screen.getByLabelText('비밀번호'), {
      target: { value: SYNTHETIC_PASSWORD },
    });
    fireEvent.change(screen.getByLabelText('비밀번호 확인'), {
      target: { value: SYNTHETIC_PASSWORD },
    });
    const form = screen.getByRole('button', { name: '가입하기' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(SYNTHETIC_TARGET, { password: SYNTHETIC_PASSWORD });
  });

  it('shows the expired link guidance with the inquiry channel and no token text', async () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('expired');
    renderWithRouter(
      <SignupPage submitTarget={SYNTHETIC_TARGET} submit={submit} />,
      '/beta/signup',
    );
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: SYNTHETIC_PASSWORD } });
    fireEvent.change(screen.getByLabelText('비밀번호 확인'), {
      target: { value: SYNTHETIC_PASSWORD },
    });
    fireEvent.submit(screen.getByRole('button', { name: '가입하기' }).closest('form')!);
    expect(await screen.findByText('초대 링크를 더 이상 쓸 수 없어요')).toBeVisible();
    expect(screen.getByText(/support@ranikunlabs\.com로 새 초대를 요청/)).toBeVisible();
    expect(document.body.textContent).not.toContain(SYNTHETIC_TOKEN);
  });

  it('never reads, stores, or puts the ticket into the URL or storage', () => {
    document.cookie = `beta_signup_ticket=${SYNTHETIC_TOKEN}`;
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderWithRouter(<SignupPage submitTarget={null} />, '/beta/signup');
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain(SYNTHETIC_TOKEN);
    document.cookie = 'beta_signup_ticket=; Max-Age=0';
  });
});

describe('/oauth/consent', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/oauth/consent');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const verified: VerifiedConsentRequest = {
    appName: '합성 테스트 앱',
    permissions: ['synthetic-read'],
  };

  it('shows the unverified message and keeps allow disabled with no request details', () => {
    renderWithRouter(<OAuthConsentPage request={null} submitTarget={null} />, '/oauth/consent');
    expect(screen.getByText('요청 정보를 확인할 수 없어요')).toBeVisible();
    expect(screen.getByRole('button', { name: '허용하기 · 준비 중' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '거부하기 · 준비 중' })).toBeDisabled();
    expect(document.querySelector('dl')).toBeNull();
    expect(document.getElementById('consent-title')).toHaveTextContent('연결 허용 요청');
  });

  it('does not render the fixed Claude label as if the request were verified', () => {
    renderWithRouter(<OAuthConsentPage request={null} submitTarget={null} />, '/oauth/consent');
    const section = document.querySelector<HTMLElement>('section[aria-labelledby="consent-title"]');
    expect(section).not.toBeNull();
    expect(section!.textContent).not.toMatch(/Claude|문서 찾기/);
  });

  it('keeps allow disabled with a verified request while the target is null', () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(
      <OAuthConsentPage request={verified} submitTarget={null} submit={submit} />,
      '/oauth/consent',
    );
    expect(screen.getByText('합성 테스트 앱')).toBeVisible();
    expect(screen.getByRole('button', { name: '허용하기 · 준비 중' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '허용하기 · 준비 중' }));
    expect(submit).not.toHaveBeenCalled();
  });

  it('keeps allow disabled without a verified request even when a target exists', () => {
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(
      <OAuthConsentPage request={null} submitTarget={SYNTHETIC_TARGET} submit={submit} />,
      '/oauth/consent',
    );
    const allow = screen.getByRole('button', { name: /^허용하기/ });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(submit).not.toHaveBeenCalled();
  });

  // 확인된 요청에서만 앱 이름과 연결 표시가 나온다. 확인 전과 실패 화면은 앱을 말하지 않는다.
  const mark = () => document.querySelector('.connect-mark');
  const scopeItems = () =>
    Array.from(document.querySelectorAll('.consent-list li')).map((el) => el.textContent);
  const show = (request: VerifiedConsentRequest) =>
    renderWithRouter(<OAuthConsentPage request={request} submitTarget={null} />, '/oauth/consent');

  it('asks in one sentence and explains the known permission in plain words', () => {
    show({ appName: 'Claude (claude.ai)', permissions: ['mcp:read'] });
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /^Claude에서 Dev\sAI를 사용하도록 허용할까요\?$/,
      }),
    ).toBeVisible();
    expect(mark()).toHaveAttribute('aria-hidden', 'true');
    expect(mark()).toHaveTextContent('ClaudeDev AI');
    expect(screen.getByText('Claude (claude.ai)')).toBeVisible();
    expect(scopeItems()).toEqual([
      '답변 절차와 점검표 가져오기',
      '요청에 맞는 절차 찾기',
      '보고서 형식 검사하기',
    ]);
    expect(screen.getByText('권한 이름: mcp:read')).toBeVisible();
    expect(
      screen.getByText(/파일이나 코드를 바꾸지 못하고, 수정과 실행은 연결한 AI가/),
    ).toBeVisible();
    expect(screen.getByText(/보낸 글은 Dev AI 서버로 전달돼요/)).toBeVisible();
    expect(screen.queryByText(/권한 허용$/)).toBeNull();
    const allow = screen.getByRole('button', { name: /^허용하기/ });
    expect(allow).toHaveAccessibleDescription(
      '한 번 허용하면 최대 90일 동안 이어지고, 30일 동안 쓰지 않으면 끊겨요. 허용하면 이 요청 앱이 위 권한만 쓰게 돼요.',
    );
  });

  it.each([
    [true, ' 언제든 직접 끊을 수 있어요.'],
    [false, ''],
  ])('says how long the connection lasts (direct disconnect on: %s)', (ready, ending) => {
    disconnect.ready = ready;
    try {
      show({ appName: 'Claude (claude.ai)', permissions: ['mcp:read'] });
    } finally {
      disconnect.ready = false;
    }
    const period = document.getElementById('consent-period')!;
    expect(period).toBeVisible();
    expect(period.textContent).toBe(
      `한 번 허용하면 최대 90일 동안 이어지고, 30일 동안 쓰지 않으면 끊겨요.${ending}`,
    );
  });

  it.each(['Claude (claude.ai.example.test)', 'claude', 'Claude '])(
    'shows a name that is not exactly Claude as it was given: %s',
    (appName) => {
      show({ appName, permissions: ['mcp:read'] });
      expect(document.getElementById('consent-title')!.textContent).toBe(
        `${appName}에서 Dev\u00a0AI를 사용하도록 허용할까요?`,
      );
      expect(document.querySelector('.consent-app dd')!.textContent).toBe(appName);
      expect(mark()).toHaveTextContent('AI 앱Dev AI');
    },
  );

  it('shows unknown permissions by name, without guessing or hiding them', () => {
    show({ appName: 'Claude', permissions: ['mcp:read', 'mcp:write', 'constructor'] });
    expect(scopeItems()).toHaveLength(5);
    expect(scopeItems().slice(3)).toEqual(['mcp:write', 'constructor']);
    expect(screen.getByText('권한 이름: mcp:read')).toBeVisible();
  });

  it('explains nothing when only an unknown permission is requested', () => {
    show({ appName: 'Claude', permissions: ['mcp:write'] });
    expect(scopeItems()).toEqual(['mcp:write']);
    expect(screen.queryByText(/권한 이름:|절차 찾기|서버로 전달돼요/)).toBeNull();
  });

  it('explains the document permissions only when the server lists them', () => {
    const limits = () => document.querySelector('.consent-limits p')!.textContent;
    const { unmount } = show({ appName: 'Claude', permissions: ['mcp:read'] });
    expect(document.body.textContent).not.toMatch(/문서 허브|카테고리/);
    expect(limits()).toBe(
      'Dev AI는 안내만 해요. 파일이나 코드를 바꾸지 못하고, 수정과 실행은 연결한 AI가 해요. 절차를 찾거나 검사할 때 보낸 글은 Dev AI 서버로 전달돼요.',
    );
    unmount();
    show({
      appName: 'Claude',
      permissions: [
        'documents:delete',
        'documents:update',
        'documents:create',
        'documents:read',
        'mcp:read',
      ],
    });
    expect(scopeItems()).toEqual([
      '답변 절차와 점검표 가져오기',
      '요청에 맞는 절차 찾기',
      '보고서 형식 검사하기',
      '내 문서 허브의 문서와 카테고리 찾고 읽기, 사용량 보기',
      '내 문서 허브에 새 문서와 카테고리 만들기',
      '내 문서 허브의 문서를 고치고 다른 카테고리로 옮기기',
      '내 문서 허브의 문서 지우기 (되돌릴 수 없어요)',
    ]);
    expect(
      screen.getByText(
        '권한 이름: mcp:read, documents:read, documents:create, documents:update, documents:delete',
      ),
    ).toBeVisible();
    // 저장하는 권한이 있는데 안내만 한다고 말하지 않는다.
    expect(limits()).not.toContain('안내만 해요');
    expect(limits()).toContain('수정과 실행은 연결한 AI가 해요.');
    expect(limits()).toContain(
      '연결한 AI가 저장된 문서를 고치고 지울 수 있어요. 고치기 전 내용과 지운 문서는 되살릴 수 없어요.',
    );
    expect(limits()).not.toContain('고치거나 지우지는 못해요');
    expect(screen.getByText('지운 문서는 되살릴 수 없어요')).toBeVisible();
    expect(screen.queryByText(/카테고리 목록도 읽지 못해요/)).toBeNull();
  });

  it.each([
    [
      ['documents:update', 'mcp:read'],
      '연결한 AI가 저장된 문서를 고칠 수 있어요. 고치기 전 내용은 되살릴 수 없어요. 지우지는 못해요.',
      false,
    ],
    [
      ['documents:delete', 'mcp:read'],
      '연결한 AI가 저장된 문서를 지울 수 있어요. 지운 문서는 되살릴 수 없어요. 고치지는 못해요.',
      true,
    ],
    [
      ['documents:update', 'documents:delete', 'documents:create', 'documents:read', 'mcp:read'],
      '연결한 AI가 저장된 문서를 고치고 지울 수 있어요. 고치기 전 내용과 지운 문서는 되살릴 수 없어요.',
      true,
    ],
  ])(
    'says exactly what the document edit and delete permissions allow: %j',
    (permissions, text, warns) => {
      show({ appName: 'Claude', permissions });
      const limits = document.querySelector('.consent-limits p')!.textContent!;
      expect(limits).toContain(text);
      expect(limits).not.toContain('안내만 해요');
      expect(screen.queryAllByText('지운 문서는 되살릴 수 없어요')).toHaveLength(warns ? 1 : 0);
    },
  );

  it('keeps the read and create screen unchanged without edit or delete', () => {
    show({ appName: 'Claude', permissions: ['documents:create', 'documents:read', 'mcp:read'] });
    const limits = document.querySelector('.consent-limits p')!.textContent;
    expect(limits).toBe(
      '코드나 내 컴퓨터의 파일을 바꾸지 못하고, 수정과 실행은 연결한 AI가 해요. 저장한 문서는 Dev AI 서버에 보관돼요. 저장된 문서를 고치거나 지우지는 못해요. 읽은 문서 내용은 요청 앱으로 전달돼요. 절차를 찾거나 검사할 때 보낸 글은 Dev AI 서버로 전달돼요.',
    );
    expect(screen.queryByText('지운 문서는 되살릴 수 없어요')).toBeNull();
  });

  it.each([
    [['documents:create'], 1],
    [['documents:create', 'mcp:read'], 1],
    [['documents:read'], 0],
    [['mcp:read'], 0],
  ])(
    'warns that categories cannot be read when only creating is requested: %j',
    (permissions, count) => {
      show({ appName: 'Claude', permissions });
      expect(screen.queryAllByText(/카테고리 목록도 읽지 못해요/)).toHaveLength(count);
    },
  );

  it.each([
    [['documents:create'], 1],
    [['documents:create', 'documents:read', 'mcp:read'], 1],
    [['documents:read', 'mcp:read'], 0],
    [['mcp:read'], 0],
  ])(
    'says where saved documents are kept only when saving is requested: %j',
    (permissions, count) => {
      show({ appName: 'Claude', permissions });
      expect(screen.queryAllByText(/저장한 문서는 Dev AI 서버에 보관돼요\./)).toHaveLength(count);
    },
  );

  it.each([
    [['documents:create'], true, false],
    [['documents:read'], false, true],
    [['documents:create', 'documents:read', 'mcp:read'], true, true],
    [['mcp:read'], false, false],
  ])('says what happens to my documents only for what is requested: %j', (permissions, c, r) => {
    show({ appName: 'Claude', permissions });
    const limits = document.querySelector('.consent-limits p')!.textContent;
    expect(limits.includes('저장된 문서를 고치거나 지우지는 못해요.')).toBe(c);
    expect(limits.includes('읽은 문서 내용은 요청 앱으로 전달돼요.')).toBe(r);
  });

  it.each([
    [['mcp:read']],
    [['documents:create']],
    [['mcp:read', 'documents:read']],
    [['mcp:read', 'other:scope']],
  ])('puts allow and deny in the same row whatever the permission count: %j', (permissions) => {
    show({ appName: 'Claude', permissions });
    const row = screen.getByRole('button', { name: /허용하기/ }).parentElement!;
    expect(row.className).toBe('beta-row consent-choices');
    expect([...row.children].map((button) => button.textContent!.slice(0, 4))).toEqual([
      '허용하기',
      '거부하기',
    ]);
  });

  it('says so when no permission is requested', () => {
    show({ appName: 'Claude', permissions: [] });
    expect(scopeItems()).toEqual([]);
    expect(screen.getByText('요청된 권한이 없어요.')).toBeVisible();
  });

  it('names no app and shows no mark while the request is not verified', () => {
    renderWithRouter(<OAuthConsentPage request={null} submitTarget={null} />, '/oauth/consent');
    expect(screen.getByRole('heading', { level: 1, name: '연결 허용 요청' })).toBeVisible();
    expect(mark()).toBeNull();
    expect(scopeItems()).toEqual([]);
    expect(screen.queryByText('요청 앱')).toBeNull();
    expect(screen.queryByText(/30일|90일/)).toBeNull();
  });

  it('submits one allow decision once when the request is verified, the entry is valid and the target exists', () => {
    const { submit } = deferredSubmit();
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/oauth/consent',
            state: {
              consentEntry: { clientId: 'c1', interactionUid: 'u1', bindingHash: 'f'.repeat(64) },
            },
          },
        ]}
      >
        <OAuthConsentPage request={verified} submitTarget={SYNTHETIC_TARGET} submit={submit} />
      </MemoryRouter>,
    );
    const allow = screen.getByRole('button', { name: '허용하기' });
    expect(allow).toBeEnabled();
    fireEvent.click(allow);
    fireEvent.click(allow);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(SYNTHETIC_TARGET, { decision: 'allow' });
  });

  it('shows no step number on the consent screen', () => {
    renderWithRouter(<OAuthConsentPage request={null} submitTarget={null} />, '/oauth/consent');
    expect(document.body.textContent).not.toMatch(/\d\/6|첫 연결까지의 단계/);
  });

  it.each(['/invite'])('reads the title first, then the step, on %s', (path) => {
    window.history.replaceState(null, '', path);
    const { container } = render(
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
      </MemoryRouter>,
    );
    const main = container.querySelector('main')!;
    const title = screen.getByRole('heading', { level: 1 });
    expect(main.textContent!.startsWith(`${title.textContent}첫 연결까지의 단계 `)).toBe(true);
  });

  it('keeps the next action when the request cannot be verified', () => {
    renderWithRouter(<OAuthConsentPage request={null} submitTarget={null} />, '/oauth/consent');
    expect(screen.getByText('요청 정보를 확인할 수 없어요')).toBeVisible();
    expect(
      screen.getByText('다음 행동: 연결 안내로 돌아가 AI 연결을 다시 시작해 주세요.'),
    ).toBeVisible();
  });
});

describe('status guidance', () => {
  const kinds: AuthStatusKind[] = [
    'error',
    'session_expired',
    'link_expired',
    'DEV_AI_NOT_GRANTED',
    'approval_pending',
  ];

  it.each(kinds)('renders one next action for %s and never the raw code', (kind) => {
    const { container } = render(<AuthStatusGuidance kind={kind} />);
    const nexts = container.textContent!.match(/다음 행동:/g) ?? [];
    expect(nexts).toHaveLength(1);
    expect(container.textContent).not.toContain('DEV_AI_NOT_GRANTED');
  });

  it('gives the not-granted state the inquiry channel', () => {
    render(<AuthStatusGuidance kind="DEV_AI_NOT_GRANTED" />);
    expect(screen.getByText(/support@ranikunlabs\.com로 문의해 주세요/)).toBeVisible();
  });
});

describe('route wiring', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('mounts the signup page at its beta route', () => {
    window.history.replaceState(null, '', '/beta/signup');
    render(
      <MemoryRouter initialEntries={['/beta/signup']}>
        <AppRouter />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: '계정 만들기' })).toBeVisible();
  });

  it('keeps the invite acceptance control disabled and the stepper visible', () => {
    render(
      <MemoryRouter initialEntries={['/invite']}>
        <AppRouter />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '초대 수락 · 준비 중' })).toBeDisabled();
    expect(screen.getByText('2/6 · 회원가입')).toBeVisible();
    expect(screen.getByText('현재 상태: 초대 무효')).toBeVisible();
  });
});

describe('leak and request guards (review G-m02, G-m01)', () => {
  const SECRET_PW = 'synthetic-secret-pw-7731';
  const SECRET_TICKET = 'synthetic-ticket-9981';

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes no storage value that contains the password, email, or ticket (checked by value)', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={submit} />, '/login');
    fireEvent.change(screen.getByLabelText('이메일'), { target: { value: SYNTHETIC_EMAIL } });
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: SECRET_PW } });
    fireEvent.submit(screen.getByRole('button', { name: '로그인' }).closest('form')!);
    await screen.findByRole('alert');
    const written = setItem.mock.calls.map(([key, value]) => `${key}=${value}`).join('\n');
    expect(written).not.toContain(SECRET_PW);
    expect(written).not.toContain(SYNTHETIC_EMAIL);
    expect(written).not.toContain(SECRET_TICKET);
  });

  it('never reads the document.cookie getter on the login, signup, or consent screens', () => {
    document.cookie = `beta_signup_ticket=${SECRET_TICKET}`;
    const cookieGet = vi.spyOn(Document.prototype, 'cookie', 'get');
    renderWithRouter(<LoginPage submitTarget={SYNTHETIC_TARGET} submit={vi.fn()} />, '/login');
    renderWithRouter(
      <SignupPage submitTarget={SYNTHETIC_TARGET} submit={vi.fn()} />,
      '/beta/signup',
    );
    renderWithRouter(<OAuthConsentPage request={null} submitTarget={null} />, '/oauth/consent');
    expect(cookieGet).not.toHaveBeenCalled();
    document.cookie = 'beta_signup_ticket=; Max-Age=0';
  });

  it('keeps the password and ticket out of every console channel', async () => {
    const channels = ['log', 'info', 'warn', 'error'] as const;
    const spies = channels.map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    const submit = vi.fn<SubmitFn<unknown>>().mockRejectedValue(new Error('offline'));
    renderWithRouter(
      <SignupPage submitTarget={SYNTHETIC_TARGET} submit={submit} />,
      '/beta/signup',
    );
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: SECRET_PW } });
    fireEvent.change(screen.getByLabelText('비밀번호 확인'), { target: { value: SECRET_PW } });
    fireEvent.submit(screen.getByRole('button', { name: '가입하기' }).closest('form')!);
    await screen.findByText('요청을 처리하지 못했어요');
    for (const spy of spies) {
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).not.toContain(SECRET_PW);
      expect(logged).not.toContain(SECRET_TICKET);
    }
  });

  it('sends zero requests on signup when the two passwords match and the target is null', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const submit = vi.fn<SubmitFn<unknown>>().mockResolvedValue('failed');
    renderWithRouter(<SignupPage submitTarget={null} submit={submit} />, '/beta/signup');
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: SECRET_PW } });
    fireEvent.change(screen.getByLabelText('비밀번호 확인'), { target: { value: SECRET_PW } });
    fireEvent.submit(screen.getByRole('button', { name: '가입 준비 중' }).closest('form')!);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(submit).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uses POST without an action on the login and signup forms', () => {
    const login = renderWithRouter(<LoginPage submitTarget={null} />, '/login');
    const loginForm = screen.getByLabelText('이메일').closest('form')!;
    expect(loginForm).toHaveAttribute('method', 'post');
    expect(loginForm).not.toHaveAttribute('action');
    login.unmount();
    renderWithRouter(<SignupPage submitTarget={null} />, '/beta/signup');
    const signupForm = screen.getByLabelText('비밀번호').closest('form')!;
    expect(signupForm).toHaveAttribute('method', 'post');
    expect(signupForm).not.toHaveAttribute('action');
  });
});

describe('OAuthConsentPage with consent API connection', () => {
  const verified: VerifiedConsentRequest = {
    appName: '합성 테스트 앱',
    permissions: ['synthetic-read'],
  };
  const CONFIRM = 'https://synthetic.example.test/consent/confirm';
  const TOKEN = 'https://synthetic.example.test/consent/token';
  const SECRET = 'synthetic-consent-token-secret';
  const NONCE = 'N'.repeat(43);
  const OK = { nonce: NONCE, expiresAt: 1800000000 };
  const HOST = 'https://oauth.synthetic.example.test';

  function conn(
    f: typeof fetch,
    targets = { confirmUrl: CONFIRM as string | null, tokenUrl: TOKEN as string | null },
  ) {
    return {
      api: createConsentApi({ targets, getBearer: () => 'synthetic-bearer', fetchImpl: f }),
      entry: { clientId: 'c1', interactionUid: 'u1', bindingHash: 'f'.repeat(64) },
    };
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  function route(confirm: () => Promise<Response>) {
    return vi.fn<typeof fetch>((input) =>
      String(input) === TOKEN
        ? Promise.resolve(json(200, { consentToken: SECRET, expiresIn: 300 }))
        : confirm(),
    );
  }

  it('makes zero requests and keeps allow disabled when targets are null', () => {
    const f = vi.fn<typeof fetch>();
    renderWithRouter(
      <OAuthConsentPage
        request={verified}
        consent={conn(f, { confirmUrl: null, tokenUrl: null })}
      />,
      '/oauth/consent',
    );
    const allow = screen.getByRole('button', { name: '허용하기 · 준비 중' });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(f).not.toHaveBeenCalled();
  });

  it('keeps allow disabled when request is null even with targets', () => {
    const f = vi.fn<typeof fetch>();
    renderWithRouter(<OAuthConsentPage request={null} consent={conn(f)} />, '/oauth/consent');
    const allow = screen.getByRole('button', { name: '허용하기' });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(f).not.toHaveBeenCalled();
  });

  it('issues a token then confirms once, leaving no token in url, storage or console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const f = route(() => Promise.resolve(json(200, OK)));
    const { container } = renderWithRouter(
      <OAuthConsentPage
        request={verified}
        consent={conn(f)}
        oauthHost={HOST}
        navigateTo={() => {}}
      />,
      '/oauth/consent',
    );
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await screen.findByText(/허용 확인을 마쳤어요/);
    expect(f).toHaveBeenCalledTimes(2);
    expect(window.location.href).not.toContain(SECRET);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(SECRET);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(SECRET);
    expect(container.innerHTML).not.toContain(SECRET);
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(SECRET);
    spies.forEach((s) => s.mockRestore());
  });

  const failures: Array<[string, () => Promise<Response>]> = [
    ['CSRF_INVALID', () => Promise.resolve(json(403, { code: 'CSRF_INVALID' }))],
    ['410 EXPIRED', () => Promise.resolve(json(410, { code: 'EXPIRED' }))],
    ['500 GENERAL_FAILURE', () => Promise.resolve(json(500, { code: 'GENERAL_FAILURE' }))],
    ['lost response', () => Promise.reject(new TypeError('net'))],
  ];
  it.each(failures)('does not resend after %s and guides re-entry', async (_n, confirm) => {
    const f = route(confirm);
    renderWithRouter(<OAuthConsentPage request={verified} consent={conn(f)} />, '/oauth/consent');
    const allow = screen.getByRole('button', { name: '허용하기' });
    fireEvent.click(allow);
    await screen.findByText('허용 요청을 끝내지 못했어요');
    expect(f).toHaveBeenCalledTimes(2);
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(f).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/허용 확인을 마쳤어요/)).toBeNull();
  });

  it('sends one request set on a synchronous double click', async () => {
    const f = route(() => Promise.resolve(json(200, OK)));
    renderWithRouter(
      <OAuthConsentPage
        request={verified}
        consent={conn(f)}
        oauthHost={HOST}
        navigateTo={() => {}}
      />,
      '/oauth/consent',
    );
    const allow = screen.getByRole('button', { name: '허용하기' });
    fireEvent.click(allow);
    fireEvent.click(allow);
    await screen.findByText(/허용 확인을 마쳤어요/);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('does not resubmit after a 401 and asks for a fresh start', async () => {
    const f = route(() => Promise.resolve(json(401, { error: 'unauthorized' })));
    renderWithRouter(<OAuthConsentPage request={verified} consent={conn(f)} />, '/oauth/consent');
    const allow = screen.getByRole('button', { name: '허용하기' });
    fireEvent.click(allow);
    await screen.findByText('허용 요청을 끝내지 못했어요');
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['confirm', { confirmUrl: CONFIRM, tokenUrl: null }],
    ['token', { confirmUrl: null, tokenUrl: TOKEN }],
  ])('keeps allow disabled and sends nothing when only the %s URL exists', (_n, targets) => {
    const f = vi.fn<typeof fetch>();
    renderWithRouter(
      <OAuthConsentPage request={verified} consent={conn(f, targets)} />,
      '/oauth/consent',
    );
    const allow = screen.getByRole('button', { name: '허용하기 · 준비 중' });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(f).not.toHaveBeenCalled();
  });

  it('does not confirm when the Bearer changes between issue and confirm', async () => {
    const f = route(() => Promise.resolve(json(200, OK)));
    const bearers = ['synthetic-bearer-a', 'synthetic-bearer-b'];
    let i = 0;
    const c = {
      ...conn(f),
      api: createConsentApi({
        targets: { confirmUrl: CONFIRM, tokenUrl: TOKEN },
        getBearer: () => bearers[Math.min(i++, 1)]!,
        fetchImpl: f,
      }),
    };
    renderWithRouter(<OAuthConsentPage request={verified} consent={c} />, '/oauth/consent');
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await screen.findByText('허용 요청을 끝내지 못했어요');
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0]![0])).toBe(TOKEN);
    expect(screen.queryByText(/허용 확인을 마쳤어요/)).toBeNull();
  });

  it('never exposes the Bearer in url, storage, console or DOM', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const f = route(() => Promise.resolve(json(403, { error: 'CSRF_INVALID' })));
    const { container } = renderWithRouter(
      <OAuthConsentPage request={verified} consent={conn(f)} />,
      '/oauth/consent',
    );
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await screen.findByText('허용 요청을 끝내지 못했어요');
    const B = 'synthetic-bearer';
    expect(window.location.href).not.toContain(B);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(B);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(B);
    expect(container.innerHTML).not.toContain(B);
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(B);
    spies.forEach((s) => s.mockRestore());
  });

  it('navigates to the OAuth callback with the nonce only when the host is set', async () => {
    const nav = vi.fn<(url: string) => void>();
    const f = route(() => Promise.resolve(json(200, OK)));
    renderWithRouter(
      <OAuthConsentPage request={verified} consent={conn(f)} oauthHost={HOST} navigateTo={nav} />,
      '/oauth/consent',
    );
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await screen.findByText(/허용 확인을 마쳤어요/);
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav).toHaveBeenCalledWith(`${HOST}/oauth/login/callback?nonce=${NONCE}`);
    expect(nav.mock.calls[0]![0]).not.toContain('u1');
  });

  it('does not navigate or show completion when the OAuth host is null', async () => {
    const nav = vi.fn<(url: string) => void>();
    const f = route(() => Promise.resolve(json(200, OK)));
    const { container } = renderWithRouter(
      <OAuthConsentPage request={verified} consent={conn(f)} oauthHost={null} navigateTo={nav} />,
      '/oauth/consent',
    );
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await screen.findByText('허용 요청을 끝내지 못했어요');
    expect(nav).not.toHaveBeenCalled();
    expect(screen.queryByText(/허용 확인을 마쳤어요/)).toBeNull();
    expect(container.innerHTML).not.toContain(NONCE);
  });

  it('does not navigate by default when no pinned OAuth origin is configured', async () => {
    const nav = vi.fn<(url: string) => void>();
    const f = route(() => Promise.resolve(json(200, OK)));
    renderWithRouter(
      <OAuthConsentPage request={verified} consent={conn(f)} navigateTo={nav} />,
      '/oauth/consent',
    );
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await screen.findByText('허용 요청을 끝내지 못했어요');
    expect(nav).not.toHaveBeenCalled();
  });

  it('keeps the nonce out of storage, console and the DOM after navigating', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const f = route(() => Promise.resolve(json(200, OK)));
    const { container } = renderWithRouter(
      <OAuthConsentPage
        request={verified}
        consent={conn(f)}
        oauthHost={HOST}
        navigateTo={() => {}}
      />,
      '/oauth/consent',
    );
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await screen.findByText(/허용 확인을 마쳤어요/);
    expect(container.innerHTML).not.toContain(NONCE);
    expect(window.location.href).not.toContain(NONCE);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(NONCE);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(NONCE);
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(NONCE);
    spies.forEach((s) => s.mockRestore());
  });

  it('ends deny on the guidance screen with zero requests', () => {
    const f = vi.fn<typeof fetch>();
    renderWithRouter(<OAuthConsentPage request={verified} consent={conn(f)} />, '/oauth/consent');
    fireEvent.click(screen.getByRole('button', { name: '거부하기' }));
    expect(screen.getByText(/허용하지 않기로 했어요/)).toBeVisible();
    expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
    expect(f).not.toHaveBeenCalled();
  });

  it('keeps allow disabled without a request even with entry and targets', () => {
    const f = vi.fn<typeof fetch>();
    renderWithRouter(<OAuthConsentPage request={null} consent={conn(f)} />, '/oauth/consent');
    expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
  });

  it('does not allow through the legacy submit path without a valid entry', () => {
    const { submit } = deferredSubmit();
    renderWithRouter(
      <OAuthConsentPage request={verified} submitTarget={SYNTHETIC_TARGET} submit={submit} />,
      '/oauth/consent',
    );
    const allow = screen.getByRole('button', { name: '허용하기 · 준비 중' });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(submit).not.toHaveBeenCalled();
  });

  it('applies the same runtime validation to consent.entry', () => {
    const f = vi.fn<typeof fetch>();
    const bad = { clientId: 'c1', interactionUid: 'u1\n', bindingHash: 'f'.repeat(64) };
    renderWithRouter(
      <OAuthConsentPage request={verified} consent={{ api: conn(f).api, entry: bad }} />,
      '/oauth/consent',
    );
    const allow = screen.getByRole('button', { name: '허용하기 · 준비 중' });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(f).not.toHaveBeenCalled();
  });

  it('does not state an unverified server result on the deny screen', () => {
    const f = vi.fn<typeof fetch>();
    renderWithRouter(<OAuthConsentPage request={verified} consent={conn(f)} />, '/oauth/consent');
    fireEvent.click(screen.getByRole('button', { name: '거부하기' }));
    const note = screen.getByText(/허용하지 않기로 했어요/);
    expect(note.textContent).not.toMatch(/연결은 만들어지지 않았|아무것도 보내지 않았/);
    expect(f).not.toHaveBeenCalled();
  });

  it('takes the entry from router state and ignores malformed state', () => {
    const f = vi.fn<typeof fetch>();
    const { api } = conn(f);
    const good = { clientId: 'c1', interactionUid: 'u1', bindingHash: 'f'.repeat(64) };
    const { unmount } = render(
      <MemoryRouter
        initialEntries={[{ pathname: '/oauth/consent', state: { consentEntry: good } }]}
      >
        <OAuthConsentPage request={verified} consent={{ api }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled();
    unmount();
    cleanup();
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: '/oauth/consent', state: { consentEntry: { ...good, bindingHash: 'zz' } } },
        ]}
      >
        <OAuthConsentPage request={verified} consent={{ api }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '허용하기 · 준비 중' })).toBeDisabled();
  });
});

describe('LoginPage consent entry query (G3)', () => {
  const H = 'b'.repeat(64);
  const okQuery = `?clientId=c1&interactionUid=u1&bindingHash=${H}`;

  it('shows no notice for a plain login entry', () => {
    renderWithRouter(<LoginPage submitTarget={null} />, '/login');
    expect(screen.queryByText('연결 요청 정보가 올바르지 않아요')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
    expect(screen.queryByText(/Claude에 Dev\sAI 연결하기|연결을 허용할지/)).toBeNull();
    expect(document.querySelector('.connect-mark')).toBeNull();
  });

  it.each([
    ['unknown name', `${okQuery}&x=1`],
    ['duplicate name', `${okQuery}&clientId=c2`],
    ['bad hash', '?clientId=c1&interactionUid=u1&bindingHash=zz'],
  ])('rejects %s without a way into the consent flow', (_n, query) => {
    renderWithRouter(<LoginPage submitTarget={null} />, `/login${query}`);
    expect(screen.getByText('연결 요청 정보가 올바르지 않아요')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
    expect(document.querySelector('.connect-mark')).toBeNull();
    expect(screen.queryByRole('link', { name: '허용 화면으로 이동' })).toBeNull();
  });

  it('accepts a valid query, never echoes its values, and keeps submit gated', () => {
    const { container } = renderWithRouter(<LoginPage submitTarget={null} />, `/login${okQuery}`);
    expect(
      screen.getByRole('heading', { level: 1, name: /^Claude에 Dev\sAI 연결하기$/ }),
    ).toBeVisible();
    // 두 이름을 잇는 표시는 장식이라 읽어 주지 않는다.
    const mark = container.querySelector('.connect-mark');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark).toHaveTextContent('ClaudeDev AI');
    // 준비 중이라는 안내는 한 번만 나온다.
    expect(screen.getAllByText(/준비 중이에요/)).toHaveLength(1);
    expect(screen.queryByRole('link', { name: '허용 화면으로 이동' })).toBeNull();
    expect(container.innerHTML).not.toContain(H);
    expect(container.innerHTML).not.toContain('u1');
    expect(screen.getByRole('button', { name: '로그인 준비 중' })).toBeDisabled();
  });

  it('says once what happens after login when the request came from Claude', () => {
    renderWithRouter(
      <LoginPage submitTarget="https://login.example.test/session" />,
      `/login${okQuery}`,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: /^Claude에 Dev\sAI 연결하기$/ }),
    ).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('로그인하면 연결을 허용할지 물어봐요.');
    expect(screen.queryByText(/가입할 때 정한|AI 연결 요청을 받았어요/)).toBeNull();
    expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled();
  });
});
