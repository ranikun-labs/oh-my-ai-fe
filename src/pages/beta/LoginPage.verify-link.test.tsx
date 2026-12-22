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
    // 운영자 대기 안내는 '인증을 마쳤다면' 조건과 같은 문단에 있어야 미인증 사용자가 기다리기만 하지 않는다.
    expect(
      screen.getByText(
        '이메일 인증을 마쳤다면 이용 권한이 아직 없을 수 있어요. 이 경우 운영자가 이용 권한을 준 뒤에 다시 로그인해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/다음 행동: 운영자가/)).toBeNull();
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
