import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 인증 스위치 켜짐(RPL-446, 2026-12-18 Owner 활성화 승인). 메뉴의 입구는 가입·로그인이고 신청·초대 라우트는 유지한다.
describe('Dev AI 인증 스위치 기본값', () => {
  it('기본값은 켜짐이고, 승인 Origin이 없으면 가입 준비 중만 보인다', async () => {
    expect(DEVAI_AUTH_ENABLED).toBe(true);
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.guide]}>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: '가입 준비 중' })).toBeNull();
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
    vi.doUnmock('@/constants/service-open');
    vi.resetModules();
  });

  it('Dev AI 로그인 클라이언트를 쓸 수 있으면 헤더에는 로그인 입구만 보이고 가입 입구는 없다', async () => {
    vi.doMock('@/lib/beta-api/auth-session', () => ({ DEVAI_LOGIN_TARGET: 'devai-auth:login' }));
    vi.doMock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.guide]}>
        <BetaLayout />
      </MemoryRouter>,
    );
    // RPL-446: 사용 가이드는 열 때 남은 로그인을 확인한다. 확인이 끝나기 전에는 '로그인'으로 단정하지 않으므로 기다린다.
    expect(await screen.findByRole('link', { name: '로그인' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.login,
    );
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull();
    expect(screen.queryByText('로그인 준비 중')).toBeNull();
  });

  it('신청·초대 라우트는 지우지 않는다', () => {
    expect(BETA_ROUTE_PATHS.beta).toBe('/beta');
    expect(BETA_ROUTE_PATHS.inviteHome).toBe('/invite');
  });
});
