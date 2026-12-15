import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import indexHtml from '../../../index.html?raw';

import { AppRouter } from '@/app/AppRouter';
import { APPLY_FIELDS, PRIVACY_NOTICE } from '@/constants/public-notice';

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

  it('keeps the general inquiry channel as 준비 중 with no link or address until it is verified', () => {
    // premise changed: RPL-464 코멘트 11555 (2026-12-15) says the inquiry channel is 준비 중 until real delivery is verified.
    expect(PRIVACY_NOTICE.generalContactChannel).toBeNull();
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    expect(within(notice).queryByRole('link', { name: /GitHub/ })).toBeNull();
    expect(within(notice).getByText('일반 문의').nextElementSibling).toHaveTextContent('준비 중');
  });

  it('states the mail purpose without marketing mail', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('신청자에게만 초대·가입 안내 메일을 보내요');
    expect(notice).toHaveTextContent('마케팅 메일은 보내지 않아요');
    expect(notice).toHaveTextContent('Private Beta는 준비 중이에요');
  });

  it('shows the fixed retention rules and the 30-day deletion term', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    const retention = within(notice).getByText('보관 기간').nextElementSibling as HTMLElement;
    for (const rule of PRIVACY_NOTICE.retentionRules) {
      expect(retention).toHaveTextContent(rule);
    }
    expect(notice).toHaveTextContent('접수 후 30일 이내에 처리');
  });

  it('states the 90-day maximum retention, the operational-cap note, and no marketing use', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('결정 후 최대 90일 이내 삭제');
    expect(notice).toHaveTextContent('가입 완료 후 최대 90일 이내');
    expect(notice).toHaveTextContent('보관 기간은 최대 기간이에요');
    expect(notice).toHaveTextContent('더 이상 필요 없거나 법적 의무가 생기면 더 일찍 처리');
    expect(within(notice).getByText('마케팅').nextElementSibling).toHaveTextContent(
      '마케팅에 활용하지 않아요',
    );
  });

  it('contains none of the forbidden phrases and no email address or mailto', () => {
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    for (const phrase of ['Beta 종료 후 30일', '거절 즉시 삭제']) {
      expect(notice.textContent).not.toContain(phrase);
    }
    expect(notice.innerHTML).not.toMatch(/mailto:/i);
    expect(notice.textContent).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
  });

  it('shows the deletion request channel as 준비 중 while it is null and never shows an address', () => {
    expect(PRIVACY_NOTICE.deletionRequestChannel).toBeNull();
    renderAt('/');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('요청 채널: 준비 중');
    expect(notice.textContent).not.toMatch(/null|undefined|@/);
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
      const row = input?.closest('.beta-field') as HTMLElement;
      expect(within(row).getByText(field.required ? '필수' : '선택')).toBeVisible();
      expect(input?.hasAttribute('required')).toBe(field.required);
    }
  });

  it('starts with the consent checkbox unchecked and keeps submit disabled without consent', () => {
    renderAt('/beta');
    const consent = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ });
    expect(consent).not.toBeChecked();
    expect(consent).toBeRequired();
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
  });

  it('does not add a marketing consent checkbox', () => {
    renderAt('/beta');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    // premise changed: the consent summary now says 마케팅에는 쓰지 않아요. Only a marketing consent label is forbidden.
    expect(screen.queryByLabelText(/마케팅 동의/)).toBeNull();
  });

  it('keeps the document language as ko in index.html', () => {
    expect(indexHtml).toMatch(/<html lang="ko"/);
  });

  it('shows the mail purpose on the apply page without enabling submit', () => {
    renderAt('/beta');
    const main = document.querySelector('main') as HTMLElement;
    expect(within(main).getByText(/마케팅 메일은 보내지 않아요/)).toBeVisible();
    expect(within(main).queryByText(/동의하는 것으로/)).toBeNull();
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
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
});
