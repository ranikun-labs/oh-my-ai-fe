import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { CONNECTION_STATE_GUIDE } from '@/constants/availability';
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 인증 스위치 켜짐(RPL-446, 2026-12-18 Owner 활성화 승인). 메뉴의 입구는 가입·로그인이고 신청·초대 라우트는 유지한다.
describe('Dev AI 인증 스위치 기본값', () => {
  it('기본값은 켜짐이고, 승인 Origin이 없으면 가입 준비 중만 보인다', async () => {
    expect(DEVAI_AUTH_ENABLED).toBe(true);

    expect(CONNECTION_STATE_GUIDE[0]).toBe('가입 완료: 이메일 인증을 마치고 가입이 끝난 상태');
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.guide]}>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '가입 준비 중' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /신청/ })).toBeNull();
    expect(screen.getByRole('link', { name: '사용 가이드' })).toBeInTheDocument();
  });
});

describe('Dev AI 인증 스위치 켜짐 경로(모듈 목으로 주입)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: true }));
  });
  afterEach(() => {
    vi.doUnmock('@/constants/devai-auth-flag');
    vi.doUnmock('@/constants/availability');
    vi.doUnmock('@/lib/beta-api/auth-session');
    vi.doUnmock('@/constants/signup-open');
    vi.resetModules();
  });

  it('Dev AI 로그인 클라이언트를 쓸 수 있으면 헤더에 로그인 입구와 가입 입구가 함께 보인다', async () => {
    vi.doMock('@/lib/beta-api/auth-session', () => ({ DEVAI_LOGIN_TARGET: 'devai-auth:login' }));
    vi.doMock('@/constants/signup-open', () => ({ SIGNUP_OPEN: true }));
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.guide]}>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.login,
    );
    expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.signup,
    );
    expect(screen.queryByText('로그인 준비 중')).toBeNull();
  });

  it("연결 상태 안내의 '승인됨' 문구를 가입 완료로 바꾼다", async () => {
    const { CONNECTION_STATE_GUIDE: guide } = await import('@/constants/availability');
    const { CONNECTION_STATE_FIRST_LINE_AUTH } = await import('@/constants/devai-auth-copy');
    expect(guide[0]).toBe(CONNECTION_STATE_FIRST_LINE_AUTH);
    expect(guide.join('\n')).not.toContain('승인됨');
  });

  it('신청·초대 라우트는 지우지 않는다', () => {
    expect(BETA_ROUTE_PATHS.beta).toBe('/beta');
    expect(BETA_ROUTE_PATHS.inviteHome).toBe('/invite');
  });
});
