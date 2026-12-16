import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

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

  it('the home notice links point to the apply notice and move there with focus', () => {
    renderAt('/');
    const links = screen.getAllByRole('link', { name: '개인정보 안내 보기' });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/beta#notice-title');
    }
    fireEvent.click(links[0]);
    expect(document.getElementById('notice-title')).toHaveFocus();
  });

  it('the guide notice link moves to the apply notice with focus', () => {
    renderAt('/guide');
    const footer = screen.getByRole('contentinfo');
    const link = within(footer).getByRole('link', { name: '개인정보 안내 보기' });
    expect(link).toHaveAttribute('href', '/beta#notice-title');
    fireEvent.click(link);
    expect(document.getElementById('notice-title')).toHaveFocus();
  });
});
