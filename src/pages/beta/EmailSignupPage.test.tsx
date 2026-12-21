// RPL-519: 공개 웹 가입 화면(DEC-176). 모든 값은 합성 데이터다. 실제 주소·계정·비밀번호를 쓰지 않는다.
const mocks = vi.hoisted(() => ({ signup: vi.fn(), login: vi.fn() }));

vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: {
    isAvailable: () => true,
    signup: mocks.signup,
    login: mocks.login,
    confirmEmailVerification: vi.fn(),
    requestEmailVerification: vi.fn(),
  },
}));

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import { EmailSignupPage } from '@/pages/beta/EmailSignupPage';

const LOGIN_ID = 'synthetic01';
const EMAIL = 'synthetic01@example.test';
const PASSWORD = 'synthetic-pw-123';

const locations: { pathname: string; state: unknown; search: string }[] = [];
function Probe() {
  const loc = useLocation();
  locations.push({ pathname: loc.pathname, state: loc.state, search: loc.search });
  return <p>verify-screen</p>;
}

function renderSignup() {
  return render(
    <MemoryRouter initialEntries={['/beta/signup']}>
      <Routes>
        <Route path="/beta/signup" element={<EmailSignupPage />} />
        <Route path="/beta/verify-email" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function fill(values: { id?: string; email?: string; pw?: string; confirm?: string }) {
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: values.id ?? LOGIN_ID } });
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: values.email ?? EMAIL } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: values.pw ?? PASSWORD } });
  fireEvent.change(screen.getByLabelText('비밀번호 확인'), {
    target: { value: values.confirm ?? values.pw ?? PASSWORD },
  });
}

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
  it('계약 필드(loginId·email·password)만 보내고, 성공하면 인증 화면으로 loginId만 넘긴다', async () => {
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
    });
    expect(locations.at(-1)?.pathname).toBe('/beta/verify-email');
    expect(locations.at(-1)?.state).toEqual({ loginId: LOGIN_ID });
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

  it('네트워크·일시 불가는 공통 연결 오류 안내로 나온다', async () => {
    mocks.signup.mockResolvedValueOnce({ kind: 'error', reason: 'temporarily_unavailable' });
    renderSignup();
    fill({});
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    await waitFor(() => expect(screen.getByText('요청을 처리하지 못했어요')).toBeTruthy());
  });
});
