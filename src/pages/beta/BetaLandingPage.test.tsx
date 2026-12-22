import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { BetaLandingPage } from '@/pages/beta/BetaLandingPage';
import { BETA_ROUTE_PATHS, buildBetaNoticePath, buildGuideSectionPath } from '@/constants/routes';

function renderLanding() {
  return render(
    <MemoryRouter>
      <BetaLandingPage />
    </MemoryRouter>,
  );
}

// 홈 CTA가 가리는 곳. 라우트 상수 또는 같은 페이지의 기존 id뿐이다(M-02).
const ALLOWED_CTA_HREFS = new Set<string>([
  BETA_ROUTE_PATHS.guide,

  BETA_ROUTE_PATHS.connect,
  buildGuideSectionPath('general'),
  buildGuideSectionPath('developer'),
  buildBetaNoticePath(),
]);

const FORBIDDEN_HOME_TEXT =
  /github|oh-my-ai|readme|jira|confluence|knowledge_resolve|harness_route|harness_procedure|harness_check|local harness|설치 가이드|대신 수행|mcp|easy start|deep work|\bF[1-6]\b/i;

const ORDERED_SECTION_IDS = [
  'hero-title',
  'examples-title',
  'entry-title',
  'features-title',
  'how-title',
  'beta-title',
  'support-title',
];

describe('Dev AI home (C 구성, flags off)', () => {
  it('renders the seven sections in the fixed order', () => {
    const { container } = renderLanding();
    const sections = Array.from(container.children);
    expect(sections.map((el) => el.tagName)).toEqual(ORDERED_SECTION_IDS.map(() => 'SECTION'));
    expect(sections.map((el) => el.getAttribute('aria-labelledby'))).toEqual(ORDERED_SECTION_IDS);
  });

  it('uses the approved hero title as the only h1', () => {
    renderLanding();
    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent('AI와 일하는 방법을, 더 명확하게.');
  });

  it('shows the three deployed features under one V0.1 출시 예정 badge in the section heading', () => {
    const { container } = renderLanding();
    const section = container.querySelector<HTMLElement>(
      'section[aria-labelledby="features-title"]',
    )!;
    expect(section.querySelector('h2 .beta-badge')).toHaveTextContent('V0.1 출시 예정');
    const items = section.querySelectorAll('.beta-feature-item');
    expect(Array.from(items).map((li) => li.querySelector('h3')?.textContent)).toEqual([
      '작업 경로',
      '절차',
      '검수 확인',
    ]);
    expect(section.querySelector('h2')).toHaveTextContent('핵심 기능 3가지');
    expect(section).toHaveTextContent('아래 세 기능은 아직 쓸 수 없어요');
    expect(container.textContent).not.toMatch(/문서 찾기|문서를 찾|네 기능|4가지/);
    expect(container.textContent).not.toMatch(/사용 가능|지금 사용할 수|현재 제공/);
  });

  it('states the beta and AI connection scope next to the value statement', () => {
    const { container } = renderLanding();
    expect(container.textContent).toMatch(
      /신청이나 초대 없이 웹에서 가입해요\.\s*이메일 인증을 마치고 로그인한 뒤 Claude에 연결해요/,
    );
    expect(container.textContent).toMatch(
      /지금은 Claude 웹 연결만 안내해요\. Claude Code·Codex·ChatGPT는 준비 중이에요/,
    );
  });

  it('keeps forbidden internal names and claims out of the home copy', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(FORBIDDEN_HOME_TEXT);
    expect(container.innerHTML).not.toMatch(/github\.com|oh-my-ai|README/i);
  });

  it('links every CTA only to route constants or an existing same-page id', () => {
    const { container } = renderLanding();
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(ALLOWED_CTA_HREFS).toContain(href);
    }
    expect(container.innerHTML).not.toMatch(/mailto:/);
  });

  it('states once that the connected AI performs the actual work', () => {
    const { container } = renderLanding();
    const sentence = '실제 작업은 연결한 AI가 수행한다';
    expect(container.textContent?.split(sentence)).toHaveLength(2);
    expect(container.textContent).toContain('업무 방법을 확인하고 안내하며');
  });

  it('marks the example section as not a real AI response', () => {
    const { container } = renderLanding();
    const examples = container.querySelector<HTMLElement>(
      'section[aria-labelledby="examples-title"]',
    );
    expect(examples).not.toBeNull();
    expect(within(examples!).getByText('예시 화면 · 실제 AI 응답 아님')).toBeVisible();
    expect(within(examples!).getAllByRole('heading', { level: 3 })).toHaveLength(3);
    expect(examples).toHaveTextContent(
      '이 개발 결과 보고가 Dev AI의 보고 형식을 갖췄는지 확인해 줘.',
    );
    expect(examples).not.toHaveTextContent('정해진 구조');
  });

  it('shows at most one 준비 중 marker per section', () => {
    const { container } = renderLanding();
    Array.from(container.children).forEach((section) => {
      const count = (section.textContent?.match(/준비 중/g) ?? []).length;
      expect(count).toBeLessThanOrEqual(1);
    });
  });

  it('shows sign-up as preparing and never asks for an application instead', () => {
    const { container } = renderLanding();
    expect(screen.getAllByText('가입 준비 중')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull();
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).not.toContain(BETA_ROUTE_PATHS.beta);
    expect(container.textContent).not.toMatch(/신청 접수|베타 신청/);
  });

  it('shows the support address as text with no mailto link', () => {
    const { container } = renderLanding();
    const support = container.querySelector<HTMLElement>(
      'section[aria-labelledby="support-title"]',
    );
    expect(support).not.toBeNull();
    expect(within(support!).getByText('support@ranikunlabs.com')).toBeVisible();
    expect(within(support!).queryByRole('link', { name: /support@/ })).toBeNull();
    expect(support!.innerHTML).not.toMatch(/mailto:/);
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

  it('makes the guide the primary hero action while sign-up is off', () => {
    const { container } = renderLanding();
    const hero = container.querySelector<HTMLElement>('section[aria-labelledby="hero-title"]')!;
    const primary = hero.querySelector('.beta-btn-primary');

    expect(primary).toHaveTextContent('사용 가이드 보기');
    expect(primary).toHaveAttribute('href', BETA_ROUTE_PATHS.guide);
    expect(hero.querySelectorAll('.beta-ctas a')).toHaveLength(1);
  });
});

describe('Dev AI home (sign-up on)', () => {
  afterEach(() => {
    vi.doUnmock('@/lib/beta-api/auth-session');
    vi.doUnmock('@/constants/availability');
    vi.resetModules();
  });

  // 신청 접수가 열려 있어도 가입의 필수 입구로 보이면 안 된다(Open Beta).
  it.each(['preparing', 'available'] as const)(
    'links to sign-up and login, not to the application (application %s)',
    async (application) => {
      vi.resetModules();
      vi.doMock('@/lib/beta-api/auth-session', () => ({ DEVAI_LOGIN_TARGET: 'devai-auth:login' }));
      vi.doMock('@/constants/availability', async (importOriginal) => {
        const actual = await importOriginal<typeof import('@/constants/availability')>();
        return { ...actual, BETA_APPLICATION_AVAILABILITY: application };
      });
      const { BetaLandingPage: OnLanding } = await import('@/pages/beta/BetaLandingPage');
      const { container } = render(
        <MemoryRouter>
          <OnLanding />
        </MemoryRouter>,
      );
      const signup = screen.getAllByRole('link', { name: '회원가입' });
      expect(signup).toHaveLength(2);
      for (const link of signup) expect(link).toHaveAttribute('href', BETA_ROUTE_PATHS.signup);
      expect(signup[0]).toHaveClass('beta-btn-primary');
      expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute(
        'href',
        BETA_ROUTE_PATHS.login,
      );
      expect(screen.getAllByText('가입할 수 있어요').length).toBeGreaterThan(0);
      expect(container.textContent).not.toMatch(/가입 준비 중|신청 접수|베타 신청/);
      const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
      expect(hrefs).not.toContain(BETA_ROUTE_PATHS.beta);
    },
  );
});
