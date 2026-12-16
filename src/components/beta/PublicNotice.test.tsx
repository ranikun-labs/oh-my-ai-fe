import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import indexHtml from '../../../index.html?raw';

import { AppRouter } from '@/app/AppRouter';
import { ANALYTICS_NOTICE_TEXT, APPLY_FIELDS, PRIVACY_NOTICE } from '@/constants/public-notice';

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

  it('shows the verified general inquiry address as text, not as a link', () => {
    // 수신 검증 완료(2026-12-15). 채널은 텍스트로만 표시하고 mailto 링크는 두지 않는다.
    expect(PRIVACY_NOTICE.generalContactChannel).toBe('support@ranikunlabs.com');
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    expect(within(notice).getByText('일반 문의').nextElementSibling).toHaveTextContent(
      'support@ranikunlabs.com',
    );
    expect(within(notice).queryByRole('link', { name: /support@|문의/ })).toBeNull();
  });

  it('shows the Cloudflare Web Analytics notice as its own item', () => {
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    expect(within(notice).getByText('방문 통계').nextElementSibling).toHaveTextContent(
      ANALYTICS_NOTICE_TEXT,
    );
    expect(ANALYTICS_NOTICE_TEXT).toContain('Cloudflare Web Analytics');
    // 방문 통계 문구는 신청 양식 수집 항목과 섞지 않는다.
    expect(APPLY_FIELDS.map((f) => f.label)).not.toContain(ANALYTICS_NOTICE_TEXT);
    expect(within(notice).getByText('수집 항목').nextElementSibling).not.toHaveTextContent(
      'Cloudflare',
    );
  });

  it('states the mail purpose without marketing mail', () => {
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('신청자에게만 초대·가입 안내 메일을 보내요');
    expect(notice).toHaveTextContent('마케팅 메일은 보내지 않아요');
    expect(notice).toHaveTextContent('Private Beta는 준비 중이에요');
  });

  it('shows the fixed retention rules and the 30-day deletion term', () => {
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    const retention = within(notice).getByText('보관 기간').nextElementSibling as HTMLElement;
    for (const rule of PRIVACY_NOTICE.retentionRules) {
      expect(retention).toHaveTextContent(rule);
    }
    expect(notice).toHaveTextContent('요청하면 지체 없이 처리하고 결과를 알려 드려요');
    expect(notice.textContent).not.toContain('접수 후 30일');
  });

  it('states the 90-day maximum retention, the operational-cap note, and no marketing use', () => {
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('결정 후 최대 90일 보관 후 삭제');
    expect(notice).toHaveTextContent('가입 완료 후 최대 90일 보관 후');
    expect(notice).toHaveTextContent('삭제 처리에 시간이 걸릴 수 있어요');
    expect(notice.textContent).not.toMatch(/90일 (이내 )?안에 삭제|90일 이내 삭제/);
    expect(notice).toHaveTextContent('보관 기간은 최대 기간이에요');
    expect(notice).toHaveTextContent('더 이상 필요 없거나 법적 의무가 생기면 더 일찍 처리');
    expect(within(notice).getByText('마케팅').nextElementSibling).toHaveTextContent(
      '마케팅에 활용하지 않아요',
    );
  });

  it('states the 30-day expiry for unprocessed applications, the age rule, and the consent right', () => {
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent(
      '신청한 날부터 30일이 지나면 만료되어 더 이상 처리하지 않으며, 이후 삭제해요',
    );
    expect(within(notice).getByText('연령 기준').nextElementSibling).toHaveTextContent(
      '만 14세 미만은 신청할 수 없어요',
    );
    expect(notice).toHaveTextContent(
      '동의하지 않을 수 있지만, 동의하지 않으면 신청할 수 없어요',
    );
    expect(notice.textContent).not.toMatch(/서울|국외|위탁/);
  });

  it('contains none of the forbidden phrases and no mailto or personal address', () => {
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    for (const phrase of ['Beta 종료 후 30일', '거절 즉시 삭제']) {
      expect(notice.textContent).not.toContain(phrase);
    }
    expect(notice.innerHTML).not.toMatch(/mailto:/i);
    // 공개 주소는 운영 문의 주소 하나뿐이어야 한다.
    const addresses =
      notice.textContent?.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g) ?? [];
    expect(new Set(addresses)).toEqual(new Set(['support@ranikunlabs.com']));
  });

  it('shows the deletion request channel as the verified support address and no placeholder', () => {
    expect(PRIVACY_NOTICE.deletionRequestChannel).toBe('support@ranikunlabs.com');
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    expect(notice).toHaveTextContent('요청 채널: support@ranikunlabs.com');
    expect(notice.textContent).not.toMatch(/null|undefined|요청 채널: 준비 중/);
  });

  it('keeps the form fields and the notice collection list generated from one source', () => {
    renderAt('/beta');
    const notice = screen.getByRole('contentinfo');
    const expected = APPLY_FIELDS.map((f) => `${f.label}(${f.required ? '필수' : '선택'})`).join(
      ', ',
    );
    expect(within(notice).getByText('수집 항목').nextElementSibling).toHaveTextContent(expected);
    expect(APPLY_FIELDS.map((f) => f.id)).toEqual(['email', 'name', 'introduction']);
  });

  it('keeps the document language as ko in index.html', () => {
    expect(indexHtml).toMatch(/<html lang="ko"/);
  });

  it('shows the mail purpose on the apply page without enabling submit', () => {
    renderAt('/beta');
    const main = document.querySelector('main') as HTMLElement;
    expect(within(main).getByText(/마케팅 메일은 보내지 않아요/)).toBeVisible();
    expect(within(main).queryByText(/동의하는 것으로/)).toBeNull();
    // 접수 OFF에서는 폼과 제출 버튼을 렌더하지 않는다(폼 계약 검사는 ON 파일에서 한다).
    expect(screen.queryByRole('button', { name: '신청 준비 중' })).toBeNull();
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

  it('shows only the summary on non-apply pages, with a link to the full notice on the apply page', () => {
    renderAt('/');
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).queryByText('삭제 요청')).toBeNull();
    expect(within(footer).queryByText('수집 항목')).toBeNull();
    expect(within(footer).getByText('support@ranikunlabs.com')).toBeVisible();
    expect(within(footer).getByRole('link', { name: '개인정보 안내 보기' })).toHaveAttribute(
      'href',
      '/beta#notice-title',
    );
    expect(footer).toHaveTextContent(ANALYTICS_NOTICE_TEXT);
    expect(footer.innerHTML).not.toMatch(/mailto:/);
  });
});
