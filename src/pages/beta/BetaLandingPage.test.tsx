import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { BetaLandingPage } from '@/pages/beta/BetaLandingPage';

function renderLanding() {
  return render(
    <MemoryRouter>
      <BetaLandingPage />
    </MemoryRouter>,
  );
}

describe('beta landing (V0.1 IA)', () => {
  it('renders the six approved sections in the fixed order', () => {
    const { container } = renderLanding();
    const blocks = Array.from(container.children).map((el) => ({
      tag: el.tagName,
      labelledBy: el.getAttribute('aria-labelledby') ?? el.getAttribute('aria-label'),
    }));
    expect(blocks).toEqual([
      { tag: 'SECTION', labelledBy: 'hero-title' },
      { tag: 'SECTION', labelledBy: 'now-title' },
      { tag: 'SECTION', labelledBy: 'value-title' },
      { tag: 'SECTION', labelledBy: 'ways-title' },
      { tag: 'SECTION', labelledBy: 'beta-title' },
      { tag: 'SECTION', labelledBy: '랜딩 하단 안내' },
    ]);
  });

  it('keeps the brand headline as the only h1', () => {
    renderLanding();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /AI를 더 쉽게\.\s*더 깊게\./,
    );
  });

  it('marks Local Harness as available and links to the README install guide anchor', () => {
    renderLanding();
    const local = screen.getByRole('article', { name: 'Local Harness' });
    expect(within(local).getByText('지금 사용 가능')).toBeVisible();
    expect(within(local).getByRole('link', { name: /설치 가이드 보기/ })).toHaveAttribute(
      'href',
      'https://github.com/ranikun-labs/oh-my-ai#ai-설치-가이드',
    );
  });

  it('shows Remote MCP as Private Beta preparing with no connected or success wording', () => {
    renderLanding();
    const remote = screen.getByRole('article', { name: 'Remote MCP' });
    expect(within(remote).getByText('Private Beta(초대제) · 준비 중')).toBeVisible();
    expect(remote.textContent).not.toMatch(/연결됨|연결 완료|연결 성공|연결돼요|사용할 수 있어요/);
    expect(within(remote).queryByRole('button')).toBeNull();
  });

  it('labels EASY START and DEEP WORK as V0.1 이후 and never as available now', () => {
    renderLanding();
    for (const name of ['EASY START', 'DEEP WORK']) {
      const card = screen.getByRole('article', { name });
      expect(within(card).getByText('V0.1 이후')).toBeVisible();
      expect(card.textContent).not.toMatch(/지금 사용 가능|현재 제공/);
    }
  });

  it('does not render the internal F1~F6 status table', () => {
    renderLanding();
    expect(screen.queryByText(/\bF[1-6]\b/)).toBeNull();
  });

  it('shows the footer 문의 as the verified support address as text, with no mailto link', () => {
    const { container } = renderLanding();
    const footer = container.querySelector<HTMLElement>('section[aria-label="랜딩 하단 안내"]');
    expect(footer).not.toBeNull();
    const inquiry = within(footer!).getByText('문의').parentElement!;
    expect(within(inquiry).getByText('support@ranikunlabs.com')).toBeVisible();
    expect(within(footer!).queryByRole('link', { name: /문의|support@/ })).toBeNull();
    expect(footer!.innerHTML).not.toMatch(/mailto:/);
  });

  it('does not state a fixed external developer count', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/\d+\s*~\s*\d+명|3~5명/);
    // 숫자 + "명" 형태(예: "5명", "30 명")의 인원수 표기가 어떤 형태로도 없어야 한다.
    expect(container.textContent).not.toMatch(/\d+\s*명/);
  });

  it('does not expose the internal tool name knowledge_resolve', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toContain('knowledge_resolve');
    expect(container.innerHTML).not.toContain('knowledge_resolve');
  });

  it('describes V0.1 blocks as future provision while current Local Harness features stay usable now', () => {
    renderLanding();
    expect(
      screen.getByText(
        '아래 두 방식은 V0.1 이후 제공 형태 계획이에요. Local Harness의 현재 기능은 위에서 바로 쓸 수 있어요.',
      ),
    ).toBeVisible();
  });

  it('states the Private Beta application as not yet open, not as a current intake', () => {
    const { container } = renderLanding();
    expect(screen.getByText(/신청 접수가 열리면, 검토해 승인된 분께 초대/)).toBeVisible();
    expect(container.textContent).not.toMatch(/신청하면 검토 후/);
  });

  it('keeps the inquiry value free of links and the page free of email addresses other than the support address', () => {
    const { container } = renderLanding();
    const footer = container.querySelector<HTMLElement>('section[aria-label="랜딩 하단 안내"]');
    const inquiryValue = within(footer!).getByText('문의').nextElementSibling!;
    expect(inquiryValue.tagName).toBe('DD');
    expect(inquiryValue.querySelectorAll('a')).toHaveLength(0);
    // 페이지의 이메일 주소는 공개 문의 주소 하나뿐이어야 한다(개인 주소 금지).
    const addresses = container.innerHTML.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
    expect(new Set(addresses)).toEqual(new Set(['support@ranikunlabs.com']));
  });

  it('shows Remote MCP in the hero summary as 준비 중 with no connected wording', () => {
    renderLanding();
    const summary = screen.getByRole('list', { name: '현재 제공과 준비 중 요약' });
    const remoteItem = within(summary)
      .getByText(/Remote MCP:/)
      .closest('li')!;
    expect(remoteItem.textContent).toMatch(/준비 중/);
    expect(remoteItem.textContent).not.toMatch(/연결됨|연결 성공|연결돼요|사용할 수 있어요/);
  });
});
