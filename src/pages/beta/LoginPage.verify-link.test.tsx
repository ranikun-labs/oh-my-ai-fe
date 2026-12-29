// RPL-519: 로그인 실패 뒤 이메일 인증 링크와 가입 입구. 실패 안내 문구는 login-failure-guidance.test.tsx가 시험한다. 모든 값은 합성 데이터다.
// 가입이 열린 빌드를 시험한다. 닫힌 빌드는 constants/service-open.test.tsx에 있다.
vi.mock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));

vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: {
    isAvailable: () => true,
    getStatus: () => 'signed_out',
    subscribe: () => () => {},
    restoreSession: () => Promise.resolve(false),
    login: vi.fn(),
    signup: vi.fn(),
    confirmEmailVerification: vi.fn(),
    requestEmailVerification: vi.fn(),
  },
}));

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import type { SubmitFn } from '@/components/beta/useGatedSubmit';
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
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'synthetic01' } });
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
