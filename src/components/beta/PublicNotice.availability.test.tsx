import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

// 신청 기능 ON/OFF와 무관하게 같은 고지가 나와야 한다. 값만 바꿔 두 번 그린다.
const availability = vi.hoisted(() => ({ value: 'preparing' as 'preparing' | 'available' }));

vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return {
    ...actual,
    get BETA_APPLICATION_AVAILABILITY() {
      return availability.value;
    },
  };
});

function renderBetaNoticeHtml(value: 'preparing' | 'available') {
  availability.value = value;
  const view = render(
    <MemoryRouter initialEntries={['/beta']}>
      <AppRouter />
    </MemoryRouter>,
  );
  const html = screen.getByRole('contentinfo').innerHTML;
  view.unmount();
  return html;
}

describe('public notice is the same with the apply feature OFF and ON', () => {
  it('renders identical full-notice markup for preparing and available', () => {
    const off = renderBetaNoticeHtml('preparing');
    const on = renderBetaNoticeHtml('available');
    expect(off).toContain('수집 항목');
    expect(on).toBe(off);
  });
});
