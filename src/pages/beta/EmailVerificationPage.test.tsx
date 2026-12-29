// RPL-519: 이메일 인증 코드 입력 화면. 모든 값은 합성 데이터다. 실제 주소·계정·코드를 쓰지 않는다.
// 가입이 열린 빌드를 시험한다. 닫힌 빌드의 재발송 안내는 constants/service-open.test.tsx에 있다.
vi.mock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  BrowserRouter,
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router';

import type { SubmitFn, SubmitOutcome } from '@/components/beta/useGatedSubmit';
import { EmailVerificationPage, type ConfirmInput } from '@/pages/beta/EmailVerificationPage';

const SYNTHETIC_LOGIN_ID = 'synthetic01';
const SYNTHETIC_CODE = '123456';

function renderPage(
  props: {
    submit?: SubmitFn<ConfirmInput>;
    resend?: (loginId: string) => Promise<SubmitOutcome>;
    loginId?: string | null;
    initialSend?: { outcome: 'accepted' | 'failed'; at: number };
  } = {},
) {
  const base = props.loginId === null ? null : { loginId: props.loginId ?? SYNTHETIC_LOGIN_ID };
  const state =
    base === null
      ? null
      : { ...base, ...(props.initialSend ? { initialSend: props.initialSend } : {}) };
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/beta/verify-email', state }]}>
      <EmailVerificationPage
        submitTarget="synthetic-target"
        submit={props.submit}
        resend={props.resend}
      />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('이메일 인증 화면: 입력과 제출', () => {
  it('state에 loginId가 없으면 아이디 입력 칸을 보여준다', () => {
    renderPage({ loginId: null });
    expect(screen.getByLabelText('아이디')).toBeTruthy();
    expect(screen.getByLabelText('인증번호 6자리')).toBeTruthy();
  });

  it.each(['accepted', 'failed'] as const)(
    '가입 직후(첫 요청 결과 %s)에는 아이디 입력 칸을 숨긴다',
    (outcome) => {
      renderPage({ initialSend: { outcome, at: Date.now() } });
      expect(screen.queryByLabelText('아이디')).toBeNull();
    },
  );

  it('로그인 실패 뒤에는 아이디를 미리 채우고, 고친 값으로만 요청한다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('failed');
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ submit, resend });
    const id = screen.getByLabelText('아이디') as HTMLInputElement;
    expect(id.value).toBe(SYNTHETIC_LOGIN_ID);
    expect(submit).not.toHaveBeenCalled();
    expect(resend).not.toHaveBeenCalled();
    fireEvent.change(id, { target: { value: 'synthetic02' } });
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() => expect(resend).toHaveBeenCalledWith('synthetic02'));
    await waitFor(() => expect(screen.getByText(/요청을 접수했어요/)).toBeTruthy());
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][1]).toEqual({ loginId: 'synthetic02', code: SYNTHETIC_CODE });
  });

  it('아이디 형식이 맞지 않으면 요청하지 않고 오류를 연결한다', () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('done');
    renderPage({ loginId: null, submit });
    const id = screen.getByLabelText('아이디');
    fireEvent.change(id, { target: { value: 'AB' } });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    expect(submit).not.toHaveBeenCalled();
    expect(id.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('4~32자');
  });

  it('입력한 아이디와 코드로 한 번 확인하고, 재발송도 같은 아이디로 보낸다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('failed');
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ loginId: null, submit, resend });
    fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'typed-user01' } });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][1]).toEqual({ loginId: 'typed-user01', code: SYNTHETIC_CODE });
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() => expect(resend).toHaveBeenCalledWith('typed-user01'));
  });

  it('아이디가 없으면 재발송 버튼이 잠겨 있다', () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ loginId: null, resend });
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(resend).not.toHaveBeenCalled();
  });

  it('6자리 숫자가 아니면 요청을 보내지 않고 오류를 연결한다', () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('done');
    renderPage({ submit });
    const input = screen.getByLabelText('인증번호 6자리');
    fireEvent.change(input, { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    expect(submit).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('verify-code-error');
    expect(screen.getByRole('alert').textContent).toContain('6자리 숫자');
  });

  it('6자리 숫자를 loginId와 함께 한 번 보내고 성공하면 완료 안내와 로그인 이동을 보인다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('done');
    renderPage({ submit });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(screen.getByText('이메일 인증이 끝났어요')).toBeTruthy());
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][1]).toEqual({ loginId: SYNTHETIC_LOGIN_ID, code: SYNTHETIC_CODE });
    expect(screen.queryByLabelText('인증번호 6자리')).toBeNull();
    expect(screen.getByRole('link', { name: 'Claude에 연결하기' })).toHaveAttribute(
      'href',
      '/connect',
    );
    expect(screen.getByRole('link', { name: '로그인 화면으로' }).getAttribute('href')).toBe(
      '/login',
    );
  });

  it('실패(만료·횟수 초과·불일치를 구분하지 않음)는 하나의 안내와 재발급 유도로 보인다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('failed');
    renderPage({ submit });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(screen.getByText(/맞지 않거나 만료됐을 수 있어요/)).toBeTruthy());
    expect(screen.getByText(/새 인증번호를 받아 주세요/)).toBeTruthy();
    // 성공 문구는 나오지 않는다.
    expect(screen.queryByText('이메일 인증이 끝났어요')).toBeNull();
  });

  it('네트워크·제한 응답은 공통 오류 안내로 보인다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('network');
    renderPage({ submit });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(screen.getByText('요청을 처리하지 못했어요')).toBeTruthy());
  });

  it('인증 연결이 꺼져 있으면(제출 경로 null) 요청을 만들지 않고 준비 중이다', () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('done');
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: '/beta/verify-email', state: { loginId: SYNTHETIC_LOGIN_ID } },
        ]}
      >
        <EmailVerificationPage submitTarget={null} submit={submit} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '인증 준비 중' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('이메일 인증 화면: 가입 직후 첫 요청 결과', () => {
  it('첫 요청이 접수됐으면 발송을 단정하지 않고, 재발송은 서버 대기 시간만큼 잠근다', () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ resend, initialSend: { outcome: 'accepted', at: Date.now() } });
    expect(screen.getByText(/요청을 접수했어요/)).toBeTruthy();
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    expect(screen.queryByText(/요청 결과를 확인하지 못했어요/)).toBeNull();
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/초 뒤에 다시 받을 수 있어요/)).toBeTruthy();
    // 화면 진입만으로는 재발송을 다시 보내지 않는다.
    expect(resend).not.toHaveBeenCalled();
  });

  it('첫 요청이 실패했으면 다시 받기 안내를 보이고 버튼을 바로 누를 수 있다', async () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ resend, initialSend: { outcome: 'failed', at: Date.now() } });
    expect(screen.getByText(/요청 결과를 확인하지 못했어요/)).toBeTruthy();
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    const button = screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(resend).toHaveBeenCalledTimes(1));
    expect(resend).toHaveBeenCalledWith(SYNTHETIC_LOGIN_ID);
  });

  it('직접 진입(state에 첫 요청 결과 없음)은 보냈다고 말하지 않고 자동으로 보내지 않는다', () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ resend });
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    expect(screen.queryByText(/요청 결과를 확인하지 못했어요/)).toBeNull();
    expect(screen.queryByText(/요청을 접수했어요/)).toBeNull();
    expect(resend).not.toHaveBeenCalled();
  });

  it('아이디 입력으로 들어온 직접 진입도 보냈다고 말하지 않는다', () => {
    renderPage({ loginId: null });
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    expect(screen.queryByText(/요청 결과를 확인하지 못했어요/)).toBeNull();
  });
});

describe('이메일 인증 화면: 재발송', () => {
  it('재발송 요청 뒤에는 대기 시간을 보이고 버튼을 잠근다', async () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ resend });
    const button = screen.getByRole('button', { name: '인증번호 다시 받기' });
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText(/요청을 접수했어요/)).toBeTruthy());
    expect(resend).toHaveBeenCalledWith(SYNTHETIC_LOGIN_ID);
    // 202는 발송 확정이 아니라 접수다. 발송됐다고 단정하지 않는다.
    expect(screen.queryByText(/발송했어요/)).toBeNull();
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/초 뒤에 다시 받을 수 있어요/)).toBeTruthy();
  });

  it('재발송 실패는 잠시 뒤 다시 시도하라고 안내하고 버튼은 다시 쓸 수 있다', async () => {
    const resend = vi
      .fn<(loginId: string) => Promise<SubmitOutcome>>()
      .mockResolvedValue('network');
    renderPage({ resend });
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() =>
      expect(screen.getByText(/새 인증번호 요청을 처리하지 못했어요/)).toBeTruthy(),
    );
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});

describe('이메일 인증 화면: 첫 요청 상태 보정과 live 영역(RPL-446 보강)', () => {
  it('미래 시각이나 유한하지 않은 시각은 버려서 재발송 잠금이 60초를 넘지 않는다', () => {
    const future = Date.now() + 3_600_000;
    const { unmount } = renderPage({ initialSend: { outcome: 'accepted', at: future } });
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.queryByText(/초 뒤에 다시 받을 수 있어요/)).toBeNull();
    expect(screen.queryByText(/요청을 접수했어요/)).toBeNull();
    unmount();
    renderPage({ initialSend: { outcome: 'accepted', at: Number.NaN } });
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.queryByText(/초 뒤에 다시 받을 수 있어요/)).toBeNull();
  });

  it('카운트다운은 live 영역(role=status) 밖에 있다', () => {
    renderPage({ initialSend: { outcome: 'accepted', at: Date.now() } });
    const countdown = screen.getByText(/초 뒤에 다시 받을 수 있어요/);
    expect(countdown.closest('[role="status"]')).toBeNull();
    expect(countdown.closest('[aria-live]')).toBeNull();
  });

  it('실패 뒤 재발송이 접수되면 state를 접수 결과로 바꿔 새로고침해도 실패 문구가 돌아오지 않는다', async () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    const seen: { type: string; state: unknown }[] = [];
    function Probe() {
      const loc = useLocation();
      seen.push({ type: useNavigationType(), state: loc.state });
      return null;
    }
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/beta/verify-email',
            state: {
              loginId: SYNTHETIC_LOGIN_ID,
              initialSend: { outcome: 'failed', at: Date.now() },
            },
          },
        ]}
      >
        <Probe />
        <EmailVerificationPage submitTarget="synthetic-target" resend={resend} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() => expect(screen.getByText(/요청을 접수했어요/)).toBeTruthy());
    // 접수 문구가 먼저 그려지고 화면 이동(replace)은 그 뒤에 반영될 수 있다. 이동이 끝날 때까지 기다린다.
    await waitFor(() => expect(seen.at(-1)?.type).toBe('REPLACE'));
    const last = seen.at(-1);
    expect(last?.state).toMatchObject({
      loginId: SYNTHETIC_LOGIN_ID,
      initialSend: { outcome: 'accepted' },
    });
    expect(screen.queryByText(/요청 결과를 확인하지 못했어요/)).toBeNull();
  });

  it('직접 진입에서 재발송이 접수돼도 state에 접수 결과를 새로 넣지 않는다', async () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    const seen: { type: string; state: unknown }[] = [];
    function Probe() {
      const loc = useLocation();
      seen.push({ type: useNavigationType(), state: loc.state });
      return null;
    }
    render(
      <MemoryRouter initialEntries={[{ pathname: '/beta/verify-email', state: null }]}>
        <Probe />
        <EmailVerificationPage submitTarget="synthetic-target" resend={resend} />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'typed-user01' } });
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() => expect(screen.getByText(/요청을 접수했어요/)).toBeTruthy());
    expect(seen.every((entry) => entry.type !== 'REPLACE')).toBe(true);
    expect(JSON.stringify(seen.at(-1)?.state ?? null)).not.toContain('initialSend');
  });
});

describe('이메일 인증 화면: 떠난 뒤 늦은 재발송 응답(RPL-446 d1)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('재발송 응답이 늦게 와도 다른 화면으로 떠났으면 인증 화면으로 되돌리지 않는다', async () => {
    // BrowserRouter는 history.state.usr에서 라우터 state를 읽는다.
    window.history.replaceState(
      {
        usr: { loginId: SYNTHETIC_LOGIN_ID, initialSend: { outcome: 'failed', at: Date.now() } },
        key: 'd1-test',
        idx: 0,
      },
      '',
      '/beta/verify-email',
    );
    let resolveResend!: (outcome: SubmitOutcome) => void;
    const resend = vi.fn(
      () =>
        new Promise<SubmitOutcome>((resolve) => {
          resolveResend = resolve;
        }),
    );
    render(
      <BrowserRouter>
        <Link to="/login">로그인 이동</Link>
        <Routes>
          <Route
            path="/beta/verify-email"
            element={<EmailVerificationPage submitTarget="synthetic-target" resend={resend} />}
          />
          <Route path="/login" element={<p>login-screen</p>} />
        </Routes>
      </BrowserRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() => expect(resend).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('link', { name: '로그인 이동' }));
    await waitFor(() => expect(screen.getByText('login-screen')).toBeTruthy());
    await act(async () => {
      resolveResend('done');
    });
    expect(window.location.pathname).toBe('/login');
    expect(screen.getByText('login-screen')).toBeTruthy();
  });
});

describe('이메일 인증 화면: 카운트다운과 재발송 버튼 연결', () => {
  it('카운트다운이 보이면 재발송 버튼의 설명(aria-describedby)에 함께 연결된다', () => {
    renderPage({ initialSend: { outcome: 'accepted', at: Date.now() } });
    const button = screen.getByRole('button', { name: '인증번호 다시 받기' });
    const described = (button.getAttribute('aria-describedby') ?? '').split(' ');
    expect(described).toContain('verify-cooldown');
    const countdown = document.getElementById('verify-cooldown');
    expect(countdown?.textContent).toMatch(/초 뒤에 다시 받을 수 있어요/);
  });
});
