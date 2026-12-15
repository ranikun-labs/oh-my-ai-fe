import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { BetaLayout } from '@/components/layout/BetaLayout';

// 공통 헤더 CTA는 신청 플래그를 따른다. 꺼짐: 안내 화면, 켜짐: 신청 화면.
function renderLayout() {
  return render(
    <MemoryRouter>
      <BetaLayout />
    </MemoryRouter>,
  );
}

describe('header apply CTA follows the application flag', () => {
  afterEach(() => {
    vi.doUnmock('@/constants/availability');
    vi.resetModules();
  });

  it('shows the status guide link when the flag is off', () => {
    renderLayout();
    expect(screen.getByRole('link', { name: '신청 안내 보기' })).toHaveAttribute('href', '/beta');
    expect(screen.queryByRole('link', { name: '무료 베타 신청' })).toBeNull();
  });

  it('shows the active apply CTA when the flag is on', async () => {
    vi.resetModules();
    vi.doMock('@/constants/availability', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/constants/availability')>();
      return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
    });
    const { BetaLayout: OnLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter>
        <OnLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '무료 베타 신청' })).toHaveAttribute('href', '/beta');
    expect(screen.queryByRole('link', { name: '신청 안내 보기' })).toBeNull();
  });
});
