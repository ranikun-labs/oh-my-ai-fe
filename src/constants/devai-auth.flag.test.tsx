import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { CONNECTION_STATE_GUIDE } from '@/constants/availability';
import { APPLY_INVITE_ENTRY_VISIBLE, DEVAI_AUTH_ENABLED } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 플래그 꺼짐(기본) 회귀와 켜짐 경로. 켜짐은 모듈 목으로 주입한다.
describe('Dev AI 인증 플래그 꺼짐(기본)', () => {
  it('기본값은 꺼짐이고 신청 진입이 그대로 보인다', async () => {
    expect(DEVAI_AUTH_ENABLED).toBe(false);
    expect(APPLY_INVITE_ENTRY_VISIBLE).toBe(true);
    expect(CONNECTION_STATE_GUIDE[0]).toBe('승인됨: 베타 신청이 승인된 상태');
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '신청 안내 보기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.beta,
    );
  });
});

describe('Dev AI 인증 플래그 켜짐 경로', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('@/constants/devai-auth', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/constants/devai-auth')>();
      return { ...actual, DEVAI_AUTH_ENABLED: true, APPLY_INVITE_ENTRY_VISIBLE: false };
    });
  });
  afterEach(() => {
    vi.doUnmock('@/constants/devai-auth');
    vi.resetModules();
  });

  it('헤더에서 신청 CTA를 빼되 다른 메뉴는 유지한다', async () => {
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: '신청 안내 보기' })).toBeNull();
    expect(screen.queryByRole('link', { name: '무료 베타 신청' })).toBeNull();
    expect(screen.getByRole('link', { name: '사용 가이드' })).toBeInTheDocument();
  });

  it('홈에서 신청·초대 CTA와 접수 문구를 빼고 가입을 가능하다고 보이게 하지 않는다', async () => {
    const { BetaLandingPage } = await import('@/pages/beta/BetaLandingPage');
    render(
      <MemoryRouter>
        <BetaLandingPage />
      </MemoryRouter>,
    );
    const toApply = screen
      .queryAllByRole('link')
      .filter((a) => a.getAttribute('href') === BETA_ROUTE_PATHS.beta);
    expect(toApply.map((a) => a.textContent)).not.toContain('베타 신청 안내');
    expect(toApply.map((a) => a.textContent)).not.toContain('무료 베타 신청');
    expect(screen.queryByText('신청 접수 준비 중')).toBeNull();
    expect(screen.queryByText('신청 접수 중')).toBeNull();
    expect(screen.getAllByText('가입 기능 준비 중').length).toBeGreaterThan(0);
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
