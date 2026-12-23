// "Google로 계속하기" 버튼 노출(RPL-557). 스위치 켜짐·꺼짐과 로그인 화면 연결을 합성 값으로 시험한다.
// 가입이 열린 빌드를 시험한다. 닫힌 빌드는 constants/signup-switch.test.tsx에 있다.
vi.mock('@/constants/signup-open', () => ({ SIGNUP_OPEN: true }));
// 가입 주소는 모듈을 읽을 때 정해지므로 import보다 먼저 넣는다.
vi.hoisted(() => vi.stubEnv('VITE_BETA_API_ORIGIN', 'https://api.devai.ranikunlabs.com'));

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';

const flags = vi.hoisted(() => ({ auth: true, google: true, button: true }));

vi.mock('@/constants/devai-auth-flag', () => ({
  get DEVAI_AUTH_ENABLED() {
    return flags.auth;
  },
}));
vi.mock('@/constants/devai-google-flag', () => ({
  get DEVAI_GOOGLE_LOGIN_ENABLED() {
    return flags.google;
  },
  get DEVAI_GOOGLE_BUTTON_ENABLED() {
    return flags.button;
  },
}));

import { AppRouter } from '@/app/AppRouter';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { parseConsentEntry } from '@/lib/beta-api/consent-entry';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { LoginPage } from '@/pages/beta/LoginPage';

const HASH = 'b'.repeat(64);
const ENTRY_SEARCH = `?clientId=client_1&interactionUid=uid-1&bindingHash=${HASH}&scope=docs%3Aread`;

describe('Google로 계속하기 버튼', () => {
  beforeEach(() => {
    flags.auth = true;
    flags.google = true;
    flags.button = true;
    vi.stubEnv('VITE_BETA_API_ORIGIN', APPROVED_BETA_API_ORIGIN);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it('스위치가 켜져 있으면 보이고 웹 로그인 시작 주소로 연결된다', () => {
    render(<GoogleLoginButton />);
    expect(screen.getByRole('link', { name: 'Google로 계속하기' })).toHaveAttribute(
      'href',
      `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/google/start`,
    );
  });

  it('스위치가 꺼져 있으면 아무것도 그리지 않는다', () => {
    flags.google = false;
    render(<GoogleLoginButton />);
    expect(screen.queryByRole('link', { name: 'Google로 계속하기' })).toBeNull();
  });

  it('동의 진입값이 있으면 시작 주소에 같은 쿼리를 붙인다', () => {
    render(<GoogleLoginButton entry={parseConsentEntry(ENTRY_SEARCH)} />);
    expect(screen.getByRole('link', { name: 'Google로 계속하기' })).toHaveAttribute(
      'href',
      `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/google/start?clientId=client_1&interactionUid=uid-1&bindingHash=${HASH}&scope=docs%3Aread`,
    );
  });

  it('잘못된 진입값이면 버튼을 그리지 않는다', () => {
    render(<GoogleLoginButton entry={{ kind: 'invalid' }} />);
    expect(screen.queryByRole('link', { name: 'Google로 계속하기' })).toBeNull();
  });

  it('로그인 화면에 같은 버튼이 붙고, 이메일 입력 폼은 그대로 남는다', () => {
    render(
      <MemoryRouter initialEntries={[`/login${ENTRY_SEARCH}`]}>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Google로 계속하기' })).toBeInTheDocument();
    expect(screen.getByLabelText('아이디')).toBeInTheDocument();
  });

  // 화면 컴포넌트가 아니라 실제 라우트로 확인한다. 라우트에 없는 화면에만 버튼이 붙는 누락을 잡는다.
  it.each(['/login', '/beta/signup'])('실제 라우트 %s에서 스위치대로 버튼이 바뀐다', (path) => {
    const renderRoute = () =>
      render(
        <MemoryRouter initialEntries={[path]}>
          <AppRouter />
        </MemoryRouter>,
      );
    renderRoute();
    expect(screen.getByRole('link', { name: 'Google로 계속하기' })).toHaveAttribute(
      'href',
      `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/google/start`,
    );
    expect(screen.getByLabelText('아이디')).toBeInTheDocument();
    cleanup();
    flags.google = false;
    renderRoute();
    expect(screen.queryByRole('link', { name: 'Google로 계속하기' })).toBeNull();
    expect(screen.getByLabelText('아이디')).toBeInTheDocument();
  });

  it('가입 화면의 Google 안내는 스위치가 켜졌을 때만 보인다', () => {
    const notice = 'Google로 가입하면 아이디·비밀번호 입력과 이메일 인증이 필요 없어요.';
    const renderSignup = () =>
      render(
        <MemoryRouter initialEntries={['/beta/signup']}>
          <AppRouter />
        </MemoryRouter>,
      );
    renderSignup();
    expect(screen.getByText(notice)).toBeInTheDocument();
    cleanup();
    flags.google = false;
    const { container } = renderSignup();
    expect(container).not.toHaveTextContent('Google');
  });

  it.each(['/', '/login', `/login${ENTRY_SEARCH}`, '/beta/signup'])(
    '버튼만 끈 빌드의 %s에는 Google 버튼도 안내도 없다',
    (path) => {
      flags.button = false;
      const { container } = render(
        <MemoryRouter initialEntries={[path]}>
          <AppRouter />
        </MemoryRouter>,
      );
      expect(container).not.toHaveTextContent('Google');
      expect(container.querySelector('a[href*="google/start"], .auth-or')).toBeNull();
    },
  );

  it('스위치가 꺼진 로그인 화면에는 Google 버튼이 없다', () => {
    flags.google = false;
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: 'Google로 계속하기' })).toBeNull();
    expect(screen.getByLabelText('아이디')).toBeInTheDocument();
  });
});
