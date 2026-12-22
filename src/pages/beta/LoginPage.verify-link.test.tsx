// RPL-519: 로그인 실패 뒤 이메일 인증 안내와 이용 권한 없음 안내(미인증 여부는 단정하지 않는다). 모든 값은 합성 데이터다.
const mocks = vi.hoisted(() => ({ login: vi.fn() }));

vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: {
    isAvailable: () => true,
    login: mocks.login,
    signup: vi.fn(),
    confirmEmailVerification: vi.fn(),
    requestEmailVerification: vi.fn(),
  },
}));

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import type { SubmitFn } from '@/components/beta/useGatedSubmit';
import { DEVAI_LOGIN_TARGET } from '@/lib/beta-api/auth-session';
import { LoginPage, type LoginInput } from '@/pages/beta/LoginPage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function fillAndSubmit(submit: SubmitFn<LoginInput>) {
  render(
    <MemoryRouter>
      <LoginPage submitTarget="synthetic-target" submit={submit} />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'synthetic01' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw-123' } });
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
}

describe('로그인 실패 뒤 이메일 인증 안내', () => {
  it('로그인이 실패하면 이메일 인증 화면 링크가 보인다', async () => {
    const submit = vi.fn<SubmitFn<LoginInput>>().mockResolvedValue('failed');
    fillAndSubmit(submit);
    const link = await waitFor(() =>
      screen.getByRole('link', { name: '이메일 인증을 아직 마치지 않았나요?' }),
    );
    expect(link.getAttribute('href')).toBe('/beta/verify-email');
  });

  it('실패 전에는 링크가 보이지 않는다', () => {
    const submit = vi.fn<SubmitFn<LoginInput>>().mockResolvedValue('failed');
    render(
      <MemoryRouter>
        <LoginPage submitTarget="synthetic-target" submit={submit} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: '이메일 인증을 아직 마치지 않았나요?' })).toBeNull();
  });
});

describe('로그인: 403 DEV_AI_NOT_GRANTED는 미인증·권한 없음을 단정하지 않고 인증 안내를 함께 보여준다', () => {
  it('서버 403 DEV_AI_NOT_GRANTED는 로그인 불가 안내이고 승인 대기 문구가 아니다', async () => {
    mocks.login.mockResolvedValue({ kind: 'error', reason: 'not_granted' });
    render(
      <MemoryRouter>
        <LoginPage submitTarget={DEVAI_LOGIN_TARGET} />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'synthetic01' } });
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw-123' } });
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(screen.getByText('아직 로그인할 수 없어요')).toBeTruthy());
    expect(screen.getByText(/이메일 인증을 아직 마치지 않았다면 먼저 인증해 주세요/)).toBeTruthy();
    // 문의 안내는 '인증을 마쳤다면' 조건과 같은 문단에 있어야 미인증 사용자가 인증을 건너뛰지 않는다.
    expect(
      screen.getByText(
        '이메일 인증을 마쳤는데도 로그인할 수 없다면 이용이 제한된 계정일 수 있어요. support@ranikunlabs.com로 문의해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/운영자/)).toBeNull();
    expect(screen.queryByText(/승인 대기/)).toBeNull();
    expect(screen.queryByText('아직 이용 승인 전이에요')).toBeNull();
    expect(screen.getByRole('link', { name: '이메일 인증을 아직 마치지 않았나요?' })).toBeTruthy();
    expect(screen.queryByText(/아이디 또는 비밀번호가 맞지 않아요/)).toBeNull();
    expect(mocks.login).toHaveBeenCalledWith({
      loginId: 'synthetic01',
      password: 'synthetic-pw-123',
    });
  });
});

describe('로그인 화면의 가입 입구와 준비 중 안내', () => {
  it('로그인이 켜져 있으면 가입으로 연결하고 준비 중·신청 안내를 보이지 않는다', () => {
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '회원가입' }).getAttribute('href')).toBe(
      '/beta/signup',
    );
    expect(container.textContent).not.toMatch(/준비 중|신청/);
  });

  it('제출할 수 없으면 준비 중 안내를 유지한다', () => {
    render(
      <MemoryRouter>
        <LoginPage submitTarget={null} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/아직 연결 준비 중이에요/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '로그인 준비 중' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /신청/ })).toBeNull();
  });
});
