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

describe('Dev AI landing (product-first, flags off)', () => {
  it('renders the four approved sections in the fixed order', () => {
    const { container } = renderLanding();
    const blocks = Array.from(container.children).map((el) => ({
      tag: el.tagName,
      labelledBy: el.getAttribute('aria-labelledby') ?? el.getAttribute('aria-label'),
    }));
    expect(blocks).toEqual([
      { tag: 'SECTION', labelledBy: 'hero-title' },
      { tag: 'SECTION', labelledBy: 'now-title' },
      { tag: 'SECTION', labelledBy: 'value-title' },
      { tag: 'SECTION', labelledBy: 'beta-title' },
      { tag: 'SECTION', labelledBy: '랜딩 하단 안내' },
    ]);
  });

  it('uses Dev AI as the only h1', () => {
    renderLanding();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dev AI');
  });

  it('links to no external repository, README, or install guide', () => {
    const { container } = renderLanding();
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs.every((href) => href?.startsWith('/'))).toBe(true);
    expect(container.innerHTML).not.toMatch(/github\.com|oh-my-ai|README/i);
    expect(container.textContent).not.toMatch(/Local Harness|설치 가이드/);
  });

  it('shows Remote MCP only as V0.1 출시 예정, never as available or connected', () => {
    renderLanding();
    const remote = screen.getByRole('article', { name: 'Remote MCP 연결' });
    expect(within(remote).getByText('V0.1 출시 예정')).toBeVisible();
    expect(remote.textContent).not.toMatch(/연결됨|연결 완료|연결 성공|사용 가능|지금 사용/);
    expect(within(remote).queryByRole('button')).toBeNull();
  });

  it('labels every V0.1 feature as 출시 예정', () => {
    const { container } = renderLanding();
    const rows = container.querySelectorAll('.beta-feature-row');
    expect(rows).toHaveLength(4);
    rows.forEach((row) => expect(row.textContent).toMatch(/출시 예정/));
    expect(container.textContent).not.toMatch(/사용 가능|지금 사용할 수|현재 제공/);
  });

  it('does not render the internal F1~F6 status table or internal tool names', () => {
    const { container } = renderLanding();
    expect(screen.queryByText(/\bF[1-6]\b/)).toBeNull();
    expect(container.innerHTML).not.toMatch(
      /knowledge_resolve|harness_route|harness_procedure|harness_check/,
    );
  });

  it('does not show EASY START or DEEP WORK plans on the public landing', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/EASY START|DEEP WORK/);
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

  it('keeps the page free of email addresses other than the support address', () => {
    const { container } = renderLanding();
    const addresses = container.innerHTML.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
    expect(new Set(addresses)).toEqual(new Set(['support@ranikunlabs.com']));
  });

  it('does not state a fixed external developer count', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/\d+\s*~\s*\d+명|3~5명/);
    expect(container.textContent).not.toMatch(/\d+\s*명/);
  });

  it('shows the application as not yet open with a link to the apply status page', () => {
    renderLanding();
    expect(screen.getAllByText('신청 접수 준비 중').length).toBeGreaterThan(0);
    for (const link of screen.getAllByRole('link', { name: '신청 안내 보기' })) {
      expect(link).toHaveAttribute('href', '/beta');
    }
    expect(screen.queryByRole('link', { name: '무료 베타 신청' })).toBeNull();
  });

  it('links to the in-product usage guide', () => {
    renderLanding();
    expect(screen.getByRole('link', { name: '사용 가이드 보기' })).toHaveAttribute(
      'href',
      '/guide',
    );
  });
});

describe('Dev AI landing (application flag on)', () => {
  afterEach(() => {
    vi.doUnmock('@/constants/availability');
    vi.resetModules();
  });

  it('shows the active apply CTA and open status when the flag is on', async () => {
    vi.resetModules();
    vi.doMock('@/constants/availability', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/constants/availability')>();
      return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
    });
    const { BetaLandingPage: OnLanding } = await import('@/pages/beta/BetaLandingPage');
    render(
      <MemoryRouter>
        <OnLanding />
      </MemoryRouter>,
    );
    for (const link of screen.getAllByRole('link', { name: '무료 베타 신청' })) {
      expect(link).toHaveAttribute('href', '/beta');
    }
    expect(screen.getAllByText('신청 접수 중').length).toBeGreaterThan(0);
    expect(screen.queryByText('신청 접수 준비 중')).toBeNull();
  });
});
