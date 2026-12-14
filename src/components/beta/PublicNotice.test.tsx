import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import indexHtml from '../../../index.html?raw';

import { AppRouter } from '@/app/AppRouter';
import { CONTACT_URL, PRIVACY_NOTICE } from '@/constants/public-notice';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('public notice', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('shows the public contact link to the GitHub organization', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    const link = within(notice).getByRole('link', { name: /GitHub 조직 페이지/ });
    expect(link).toHaveAttribute('href', CONTACT_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders the retention period as 준비 중 while the value is null', () => {
    expect(PRIVACY_NOTICE.retentionPeriod).toBeNull();
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    const term = within(notice).getByText('보관 기간');
    expect(term.nextElementSibling).toHaveTextContent('준비 중');
    expect(notice.textContent).not.toMatch(/null|undefined/);
  });

  it('states the mail purpose without marketing mail', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('신청자에게만 초대·가입 안내 메일을 보내요');
    expect(notice).toHaveTextContent('마케팅 메일은 보내지 않아요');
    expect(notice).toHaveTextContent('Private Beta는 준비 중이에요');
  });

  it('keeps the heading order without skipped levels on the landing page', () => {
    const { container } = renderAt('/');
    const levels = Array.from(container.querySelectorAll('h1, h2, h3')).map((el) =>
      Number(el.tagName.slice(1)),
    );
    expect(levels[0]).toBe(1);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the document language as ko in index.html', () => {
    expect(indexHtml).toMatch(/<html lang="ko"/);
  });

  it('shows the mail purpose on the apply page without enabling submit', () => {
    renderAt('/beta');
    const main = document.querySelector('main');
    expect(main).not.toBeNull();
    expect(within(main as HTMLElement).getByText(/마케팅 메일은 보내지 않아요/)).toBeVisible();
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
  });
});
