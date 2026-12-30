import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

// 전문 고지는 신청 화면에만 있고, 신청 화면은 접수를 다시 열 때만 보인다(RPL-626). 그래서 접수 열림으로 고정한다.
vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

// 끝 슬래시 경로와 고지 링크 이동을 검사한다. Workers는 /beta를 /beta/로 리다이렉트한다(wrangler.jsonc).
describe('beta notice: trailing slash, hash target, and links', () => {
  let scrolled: Element[];
  const original = Element.prototype.scrollIntoView;

  beforeEach(() => {
    scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this as Element);
    };
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = original;
  });

  it.each(['/beta', '/beta/'])('shows the full notice at %s', (path) => {
    renderAt(path);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText('수집 항목')).toBeVisible();
    expect(within(footer).getByText('보관 기간')).toBeVisible();
    expect(footer.querySelector('#notice-title')).not.toBeNull();
  });

  it('renders the same notice markup for /beta and /beta/ (hydration parity)', () => {
    const first = renderAt('/beta');
    const htmlA = screen.getByRole('contentinfo').innerHTML;
    first.unmount();
    renderAt('/beta/');
    expect(screen.getByRole('contentinfo').innerHTML).toBe(htmlA);
  });

  it.each(['/beta#notice-title', '/beta/#notice-title'])(
    'scrolls to and focuses the notice heading on a direct load of %s',
    (path) => {
      renderAt(path);
      const heading = document.getElementById('notice-title');
      expect(heading).not.toBeNull();
      expect(scrolled).toContain(heading);
      expect(heading).toHaveFocus();
    },
  );

  // 바닥글은 홈에만 있다(RPL-633). 홈 바닥글은 처리방침·약관 링크와 문의 주소를 한 번씩 보인다.
  it('the footer on the home page shows contact, privacy policy, and terms exactly once', () => {
    renderAt('/');
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getAllByRole('link').map((el) => el.getAttribute('href'))).toEqual([
      '/privacy',
      '/terms',
    ]);
    expect(footer.getAllByText('support@ranikunlabs.com')).toHaveLength(1);
  });

  it.each([
    '/guide',
    '/connect',
    '/login',
    '/login/google/complete',
    '/beta/signup',
    '/beta/verify-email',
    '/beta/result',
    '/oauth/consent',
    '/oauth/disconnect',
    '/invite',
    '/privacy',
    '/terms',
  ])('shows no footer on %s', (path) => {
    renderAt(path);
    expect(screen.queryByRole('contentinfo')).toBeNull();
  });

  it('the footer on the home page opens the privacy policy', () => {
    renderAt('/');
    const link = within(screen.getByRole('contentinfo')).getByRole('link', {
      name: '개인정보 처리방침',
    });
    expect(link).toHaveAttribute('href', '/privacy');
    fireEvent.click(link);
    expect(screen.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeVisible();
  });
});
