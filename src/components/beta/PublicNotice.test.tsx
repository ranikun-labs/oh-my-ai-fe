import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import indexHtml from '../../../index.html?raw';

import { AppRouter } from '@/app/AppRouter';
import { APPLY_FIELDS, CONTACT_URL, PRIVACY_NOTICE } from '@/constants/public-notice';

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

  it('states the mail purpose without marketing mail and without a consent claim', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('신청자에게만 초대·가입 안내 메일을 보내요');
    expect(notice).toHaveTextContent('마케팅 메일은 보내지 않아요');
    expect(notice.textContent).not.toMatch(/동의하는 것으로/);
    expect(notice).toHaveTextContent('Private Beta는 준비 중이에요');
  });

  it('shows deletion request, consent method and retention as 준비 중 while they are null', () => {
    expect(PRIVACY_NOTICE.deletionRequestChannel).toBeNull();
    expect(PRIVACY_NOTICE.consentMethod).toBeNull();
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    for (const term of ['보관 기간', '동의 방식', '삭제 요청']) {
      expect(within(notice).getByText(term).nextElementSibling).toHaveTextContent('준비 중');
    }
    expect(notice.textContent).not.toMatch(/null|undefined/);
  });

  it('keeps the form fields and the notice collection list generated from one source', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    const expected = APPLY_FIELDS.map((f) => `${f.label}(${f.required ? '필수' : '선택'})`).join(
      ', ',
    );
    expect(within(notice).getByText('수집 항목').nextElementSibling).toHaveTextContent(expected);
    expect(APPLY_FIELDS.map((f) => f.id)).toEqual(['email', 'name', 'introduction']);
  });

  it('marks each form field as required or optional in line with the notice', () => {
    renderAt('/beta');
    for (const field of APPLY_FIELDS) {
      const input = document.getElementById(`apply-${field.id}`);
      expect(input).not.toBeNull();
      const row = input?.closest('.beta-field');
      expect(row).not.toBeNull();
      expect(within(row as HTMLElement).getByText(field.required ? '필수' : '선택')).toBeVisible();
      expect(input?.hasAttribute('required')).toBe(field.required);
    }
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
    expect(within(main as HTMLElement).queryByText(/동의하는 것으로/)).toBeNull();
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
  });
});
