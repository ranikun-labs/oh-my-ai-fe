// RPL-519: 공개 웹 가입 화면(DEC-176). 모든 값은 합성 데이터다. 실제 주소·계정·비밀번호를 쓰지 않는다.
// 가입이 열린 빌드를 시험한다. 닫힌 빌드는 constants/signup-switch.test.tsx에 있다.
vi.mock('@/constants/signup-open', () => ({ SIGNUP_OPEN: true }));

const mocks = vi.hoisted(() => ({
  signup: vi.fn(),
  login: vi.fn(),
  requestVerification: vi.fn(),
  confirmVerification: vi.fn(),
}));

vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: {
    isAvailable: () => true,
    signup: mocks.signup,
    login: mocks.login,
    confirmEmailVerification: mocks.confirmVerification,
    requestEmailVerification: mocks.requestVerification,
  },
}));

vi.mock('@/constants/legal-owner-fields', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/constants/legal-owner-fields')>()),
  EMAIL_PRIVACY_EFFECTIVE_DATE: null,
}));

import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { EmailSignupPage } from '@/pages/beta/EmailSignupPage';
import { EmailVerificationPage } from '@/pages/beta/EmailVerificationPage';

const LOGIN_ID = 'synthetic01';
const EMAIL = 'synthetic01@example.test';
const PASSWORD = 'synthetic-pw-123';

const locations: { pathname: string; state: unknown; search: string }[] = [];
function Probe() {
  const loc = useLocation();
  locations.push({ pathname: loc.pathname, state: loc.state, search: loc.search });
  return <p>verify-screen</p>;
}

function renderSignup(strict = false) {
  const tree = (
    <MemoryRouter initialEntries={['/beta/signup']}>
      <Routes>
        <Route path="/beta/signup" element={<EmailSignupPage />} />
        <Route path="/beta/verify-email" element={<Probe />} />
      </Routes>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

function fill(values: { id?: string; email?: string; pw?: string; confirm?: string }) {
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: values.id ?? LOGIN_ID } });
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: values.email ?? EMAIL } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: values.pw ?? PASSWORD } });
  fireEvent.change(screen.getByLabelText('비밀번호 확인'), {
    target: { value: values.confirm ?? values.pw ?? PASSWORD },
  });
  // 필수 확인 2개(RPL-626). 다시 부를 때 해제되지 않게 체크되지 않은 것만 누른다.
  for (const box of screen.getAllByRole<HTMLInputElement>('checkbox'))
    if (!box.checked) fireEvent.click(box);
}

beforeEach(() => {
  mocks.signup.mockReset();
  mocks.requestVerification.mockReset().mockResolvedValue({ kind: 'ok' });
  mocks.confirmVerification.mockReset();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  locations.length = 0;
});

describe('가입 화면: 입력 검사', () => {
  it('아이디 형식이 맞지 않으면 요청하지 않는다', () => {
    renderSignup();
    fill({ id: 'AB' });
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(mocks.signup).not.toHaveBeenCalled();
    expect(screen.getByLabelText('아이디').getAttribute('aria-invalid')).toBe('true');
  });

  it('비밀번호가 8자 미만이거나 두 칸이 다르면 요청하지 않는다', () => {
    renderSignup();
    fill({ pw: 'short12' });
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(screen.getByRole('alert').textContent).toContain('72바이트');
    fill({ pw: PASSWORD, confirm: 'different-pw-1' });
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(screen.getByText(/서로 달라요/)).toBeTruthy();
    expect(mocks.signup).not.toHaveBeenCalled();
  });

  it('이메일 형식이 아니면 요청하지 않는다', () => {
    renderSignup();
    fill({ email: 'not-an-email' });
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(mocks.signup).not.toHaveBeenCalled();
  });
});

describe('가입 화면: 제출과 전환', () => {
  it('계약 필드(입력 3개, 확인 2개, 약관 버전)만 보내고, 성공하면 인증 화면으로 loginId만 넘긴다', async () => {
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
    expect(mocks.signup).toHaveBeenCalledTimes(1);
    expect(mocks.signup.mock.calls[0][0]).toEqual({
      loginId: LOGIN_ID,
      email: EMAIL,
      password: PASSWORD,
      ageConfirmed: true,
      termsAgreed: true,
      termsVersion: '1.0',
      privacyNoticeVersion: '1.0',
    });
    expect(locations.at(-1)?.pathname).toBe('/beta/verify-email');
    expect(locations.at(-1)?.state).toEqual({
      loginId: LOGIN_ID,
      initialSend: { outcome: 'accepted', at: expect.any(Number) },
    });
    // 비밀번호·이메일은 URL·state에 없다.
    expect(JSON.stringify(locations.at(-1))).not.toContain(PASSWORD);
    expect(JSON.stringify(locations.at(-1))).not.toContain(EMAIL);
  });

  it('서버 400은 입력 확인 안내로, 429는 잠시 뒤 재시도 안내로 나온다', async () => {
    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'invalid_input' });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText(/입력한 내용을 다시 확인해 주세요/)).toBeTruthy());

    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'rate_limited' });
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText(/요청이 많아 잠시 제한됐어요/)).toBeTruthy());
    expect(screen.queryByText('verify-screen')).toBeNull();
  });

  it('확인 누락, 바뀐 약관, 일시 불가를 서로 다른 안내로 알리고 인증 화면으로 가지 않는다', async () => {
    renderSignup();
    fill({});
    const submit = () => fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    const terms = () => screen.getByRole('checkbox', { name: /이용약관/ });

    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'consent_required' });
    submit();
    expect(await screen.findByText(/만 14세 이상 확인과 이용약관 동의가 필요해요/)).toBeVisible();

    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'temporarily_unavailable' });
    submit();
    expect(await screen.findByText(/지금은 가입을 처리할 수 없어요/)).toBeVisible();

    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'terms_changed' });
    submit();
    expect(await screen.findByText('약관이나 개인정보 처리방침이 바뀌었습니다')).toBeVisible();
    expect(screen.getByRole('button', { name: '화면 새로 열기' })).toBeEnabled();
    // 예전 약관에 한 동의는 풀린다. 다시 켜지 않으면 요청이 나가지 않는다.
    expect(terms()).not.toBeChecked();
    submit();
    expect(mocks.signup).toHaveBeenCalledTimes(3);
    expect(screen.queryByText('verify-screen')).toBeNull();
  });

  it('네트워크 오류는 공통 연결 오류 안내로 나온다', async () => {
    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'network' });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('요청을 처리하지 못했어요')).toBeTruthy());
  });
});

describe('가입 화면: 첫 인증번호 자동 요청', () => {
  it('가입 성공 뒤 인증번호 요청을 loginId로 정확히 1번 보낸다', async () => {
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
    expect(mocks.requestVerification).toHaveBeenCalledTimes(1);
    expect(mocks.requestVerification).toHaveBeenCalledWith(LOGIN_ID);
    expect(locations.at(-1)?.state).toMatchObject({ initialSend: { outcome: 'accepted' } });
  });

  it('React StrictMode에서도 가입 1번에 인증번호 요청은 1번이다', async () => {
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    renderSignup(true);
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
    expect(mocks.signup).toHaveBeenCalledTimes(1);
    expect(mocks.requestVerification).toHaveBeenCalledTimes(1);
  });

  it('가입 제출이 진행 중에 연타해도 가입과 인증번호 요청은 각각 1번이다', async () => {
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    renderSignup();
    fill({});
    const button = screen.getByRole('button', { name: '가입하기' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
    expect(mocks.signup).toHaveBeenCalledTimes(1);
    expect(mocks.requestVerification).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['network 응답', { kind: 'error', reason: 'network' }],
    ['서버 500 응답', { kind: 'error', reason: 'failed' }],
    ['요청 자체가 던진 오류', new Error('boom')],
  ])(
    '인증번호 요청이 %s이면 가입은 성공이므로 인증 화면으로 가고 실패로 표시한다',
    async (_name, outcome) => {
      mocks.signup.mockResolvedValue({ kind: 'ok' });
      if (outcome instanceof Error) mocks.requestVerification.mockRejectedValue(outcome);
      else mocks.requestVerification.mockResolvedValue(outcome);
      renderSignup();
      fill({});
      fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
      await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
      expect(mocks.requestVerification).toHaveBeenCalledTimes(1);
      expect(locations.at(-1)?.state).toEqual({
        loginId: LOGIN_ID,
        initialSend: { outcome: 'failed', at: expect.any(Number) },
      });
    },
  );

  it.each([
    [90, '약 2분 뒤'],
    [undefined, '잠시 뒤'],
  ])(
    '첫 인증번호 요청이 제한되면(%s초) 인증 화면이 %s 다시 하라고 바로 알린다',
    async (retryAfter, when) => {
      mocks.signup.mockResolvedValue({ kind: 'ok' });
      mocks.requestVerification.mockResolvedValue({
        kind: 'error',
        reason: 'rate_limited',
        ...(retryAfter === undefined ? {} : { retryAfter }),
      });
      render(
        <MemoryRouter initialEntries={['/beta/signup']}>
          <Routes>
            <Route path="/beta/signup" element={<EmailSignupPage />} />
            <Route
              path="/beta/verify-email"
              element={<EmailVerificationPage submitTarget="synthetic" />}
            />
          </Routes>
        </MemoryRouter>,
      );
      fill({});
      fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        `가입 요청은 접수됐지만 인증번호를 아직 보내지 못했어요. 요청이 많아 잠시 제한됐어요. ${when} 다시 시도해 주세요.`,
      );
      expect(mocks.requestVerification).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [{ limited: true, retryAfter: 120 }, 60_000, /약 1분 뒤/],
    [{ limited: true, retryAfter: 120 }, 120_000, /요청 결과를 확인하지 못했어요/],
    [{ limited: true, retryAfter: '120' }, 0, /잠시 뒤 다시 시도/],
    [{ limited: true, retryAfter: 1e9 }, 0, /잠시 뒤 다시 시도/],
    [{ limited: 'yes', retryAfter: 120 }, 0, /요청 결과를 확인하지 못했어요/],
  ])('넘겨받은 제한 정보 %j는 형식과 지난 시간(%sms)을 확인해 쓴다', (extra, passed, copy) => {
    const at = 1_000_000;
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/beta/verify-email',
            state: { loginId: LOGIN_ID, initialSend: { outcome: 'failed', at, ...extra } },
          },
        ]}
      >
        <EmailVerificationPage submitTarget="synthetic" now={() => at + passed} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(copy);
  });

  it('가입이 실패하면 인증번호 요청을 보내지 않는다', async () => {
    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'invalid_input' });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText(/입력한 내용을 다시 확인해 주세요/)).toBeTruthy());
    expect(mocks.requestVerification).not.toHaveBeenCalled();
  });

  it('인증번호 요청 값에는 비밀번호가 없고, 화면 이동 state에도 비밀번호·이메일이 없다', async () => {
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    mocks.requestVerification.mockResolvedValue({ kind: 'error', reason: 'network' });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
    expect(mocks.requestVerification.mock.calls[0]).toEqual([LOGIN_ID]);
    expect(JSON.stringify(locations.at(-1))).not.toContain(PASSWORD);
    expect(JSON.stringify(locations.at(-1))).not.toContain(EMAIL);
  });
});

describe('가입 화면: 첫 요청 시각은 응답을 받은 시각', () => {
  it('요청 응답이 늦게 와도 state의 at은 응답을 받은 뒤 시각이다', async () => {
    const clock = { now: 1_000 };
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    mocks.requestVerification.mockImplementation(async () => {
      clock.now = 9_000;
      return { kind: 'ok' };
    });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
    expect(locations.at(-1)?.state).toEqual({
      loginId: LOGIN_ID,
      initialSend: { outcome: 'accepted', at: 9_000 },
    });
    dateSpy.mockRestore();
  });
});

describe('가입 화면: 첫 요청이 끝나기 전에 떠나도 인증 화면으로 끌려가지 않는다(RPL-446 d1)', () => {
  it('첫 요청 응답이 늦게 와도 로그인 화면에 머문다', async () => {
    let resolveRequest!: (outcome: { kind: 'ok' }) => void;
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    mocks.requestVerification.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    const seen: string[] = [];
    function Track() {
      seen.push(useLocation().pathname);
      return null;
    }
    render(
      <MemoryRouter initialEntries={['/beta/signup']}>
        <Track />
        <Routes>
          <Route path="/beta/signup" element={<EmailSignupPage />} />
          <Route path="/beta/verify-email" element={<p>verify-screen</p>} />
          <Route path={BETA_ROUTE_PATHS.login} element={<p>login-screen</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(mocks.requestVerification).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('link', { name: '로그인' }));
    await waitFor(() => expect(screen.getByText('login-screen')).toBeTruthy());
    await act(async () => {
      resolveRequest({ kind: 'ok' });
    });
    expect(seen.at(-1)).toBe(BETA_ROUTE_PATHS.login);
    expect(screen.queryByText('verify-screen')).toBeNull();
  });
});

describe('가입 화면 → 인증 화면: 대문자 아이디를 그대로 이어 쓴다(RPL-603)', () => {
  it('앞뒤 공백만 떼고 대소문자를 유지해 가입·첫 요청·state·확인·재발송에 같은 값을 쓴다', async () => {
    mocks.signup.mockResolvedValue({ kind: 'ok' });
    // 첫 요청을 실패로 두면 재발송 대기(60초) 없이 바로 재발송할 수 있다.
    mocks.requestVerification.mockResolvedValueOnce({ kind: 'error', reason: 'network' });
    mocks.confirmVerification.mockResolvedValue({ kind: 'error', reason: 'invalid_input' });
    render(
      <MemoryRouter initialEntries={['/beta/signup']}>
        <Routes>
          <Route path="/beta/signup" element={<EmailSignupPage />} />
          <Route
            path="/beta/verify-email"
            element={
              <>
                <Probe />
                <EmailVerificationPage />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    fill({ id: ' Alice.Dev ' });
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeTruthy());
    expect(mocks.signup).toHaveBeenCalledWith({
      loginId: 'Alice.Dev',
      email: EMAIL,
      password: PASSWORD,
      ageConfirmed: true,
      termsAgreed: true,
      termsVersion: '1.0',
      privacyNoticeVersion: '1.0',
    });
    expect(mocks.requestVerification.mock.calls).toEqual([['Alice.Dev']]);
    expect(locations.at(-1)?.state).toMatchObject({ loginId: 'Alice.Dev' });

    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    // 확인 요청이 끝난 화면을 기다린 뒤 재발송한다(진행 중에는 재발송이 무시된다).
    await waitFor(() => expect(screen.getByText(/맞지 않거나 만료됐을 수 있어요/)).toBeTruthy());
    expect(mocks.confirmVerification.mock.calls).toEqual([
      [{ loginId: 'Alice.Dev', code: '123456' }],
    ]);

    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() =>
      expect(mocks.requestVerification.mock.calls).toEqual([['Alice.Dev'], ['Alice.Dev']]),
    );
  });
});
