import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { BetaLayout } from '@/components/layout/BetaLayout';
import { HOME_CONNECTION_COPY, homeSignupMethod } from '@/constants/home-copy';
import { ANALYTICS_NOTICE_TEXT, MARKETING_USE_TEXT } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { BetaLandingPage } from '@/pages/beta/BetaLandingPage';

function renderLanding() {
  return render(
    <MemoryRouter>
      <BetaLandingPage />
    </MemoryRouter>,
  );
}

// 가입이 꺼진 홈의 버튼이 갈 수 있는 곳. 라우트 상수뿐이다(M-02).
const ALLOWED_CTA_HREFS = new Set<string>([BETA_ROUTE_PATHS.guide, BETA_ROUTE_PATHS.connect]);

const FORBIDDEN_HOME_TEXT =
  /github|oh-my-ai|readme|jira|confluence|knowledge_resolve|harness_route|harness_procedure|harness_check|local harness|설치 가이드|대신 수행|mcp|easy start|deep work|\bF[1-6]\b/i;

const ORDERED_SECTION_IDS = [
  'hero-title',
  'moments-title',
  'deeper-title',
  'start-title',
  'future-title',
  'faq-title',
];

const section = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLElement>(`section[aria-labelledby="${id}"]`)!;

describe('Dev AI home (h2, sign-up off, connection unverified)', () => {
  it('renders the six sections in the fixed order', () => {
    const { container } = renderLanding();
    const sections = Array.from(container.children);
    expect(sections.map((el) => el.tagName)).toEqual(ORDERED_SECTION_IDS.map(() => 'SECTION'));
    expect(sections.map((el) => el.getAttribute('aria-labelledby'))).toEqual(ORDERED_SECTION_IDS);
  });

  it('uses the approved hero title as the only h1 and never skips a heading level', () => {
    const { container } = renderLanding();
    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent('Make more of AI.');
    const levels = Array.from(container.querySelectorAll('h1,h2,h3')).map((h) =>
      Number(h.tagName[1]),
    );
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
    }
  });

  it('never says the product can be used before the Claude connection is verified', () => {
    const { container } = renderLanding();
    expect(section(container, 'hero-title')).toHaveTextContent(
      '무료 오픈 베타 준비 중. Claude 웹부터 지원할 예정',
    );
    expect(section(container, 'moments-title').querySelector('h2')).toHaveTextContent(
      '이럴 때 쓸 수 있게 준비하고 있습니다',
    );
    expect(section(container, 'faq-title')).toHaveTextContent('찾아 쓰도록 준비하고 있습니다');
    expect(section(container, 'faq-title')).toHaveTextContent(
      '직접 부를 수도 있게 준비하고 있습니다',
    );
    expect(container.textContent).not.toMatch(/사용 가능|지금 사용할 수|현재 제공/);
    // 정해진 낱말이 있어야 이어지므로 아무 말이나 된다고 쓰지 않는다.
    expect(container.textContent).not.toMatch(/외울 명령어 없이|평소 말로/);
  });

  // 이 문장들은 서버의 절차 연결 규칙에서 이어지는 것을 확인했다(2026-12-22). 바꾸면 다시 확인한다.
  it('shows only the example requests that the server rules connect', () => {
    const { container } = renderLanding();
    expect(container.textContent!.match(/“[^”]+”/g)).toEqual([
      '“이 계획에 빠진 위험이 있는지 검토해 줘.”',
      '“이 내용을 쉽게 풀어 줘.”',
      '“이 결정에 문제가 있는지 봐 줘.”',
      '“오늘 한 일을 이해하기 쉽게 정리해 줘.”',
      '“Dev AI로 검토해 줘”',
    ]);
  });

  it('keeps the market example separate from unavailable hub actions', () => {
    const { container } = renderLanding();
    const story = within(section(container, 'deeper-title'));
    expect(story.getByText('봄 벼룩시장 계획 · 가상의 예시')).toBeVisible();
    expect(story.getAllByRole('listitem')).toHaveLength(3);
    expect(story.queryByText(/웹 문서 허브|내년 봄/)).toBeNull();
  });

  it('keeps forbidden internal names and claims out of the home copy', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(FORBIDDEN_HOME_TEXT);
    expect(container.innerHTML).not.toMatch(/github\.com|oh-my-ai|README/i);
  });

  it('links every CTA only to route constants', () => {
    const { container } = renderLanding();
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(ALLOWED_CTA_HREFS).toContain(href);
    }
    expect(container.innerHTML).not.toMatch(/mailto:/);
  });

  it('states that the connected AI does the work and that the example is not a real answer', () => {
    const { container } = renderLanding();
    expect(section(container, 'faq-title')).toHaveTextContent('글과 코드는 연결한 AI가 씁니다.');
    expect(section(container, 'hero-title')).toHaveTextContent(
      '예시: Dev AI가 AI에 알려 주는 것. 실제 답변은 아닙니다.',
    );
  });

  it('says the future direction is not offered now', () => {
    const { container } = renderLanding();
    expect(section(container, 'future-title')).toHaveTextContent('지금은 제공하지 않습니다.');
  });

  it('shows at most one 준비 중 marker per section', () => {
    const { container } = renderLanding();
    Array.from(container.children).forEach((el) => {
      const count = (el.textContent?.match(/준비 중/g) ?? []).length;
      expect(count).toBeLessThanOrEqual(1);
    });
  });

  it('shows sign-up as preparing and never asks for an application instead', () => {
    const { container } = renderLanding();
    expect(screen.getAllByText('가입 준비 중')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: /가입하기|무료로 시작하기/ })).toBeNull();
    expect(container.textContent).not.toMatch(/신청|초대 없이/);
  });

  it('does not state a fixed external developer count', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/\d+\s*~\s*\d+명|3~5명/);
    expect(container.textContent).not.toMatch(/\d+\s*명/);
  });

  it('makes the guide the primary hero action while sign-up is off', () => {
    const { container } = renderLanding();
    const actions = section(container, 'hero-title').querySelectorAll('a');
    expect(actions).toHaveLength(1);
    expect(actions[0]).toHaveTextContent('사용 가이드 보기');
    expect(actions[0]).toHaveAttribute('href', BETA_ROUTE_PATHS.guide);
  });
});

describe('Dev AI home footer', () => {
  it('shows each required notice once, with the support address as text', () => {
    const { container } = render(
      <MemoryRouter>
        <Routes>
          <Route element={<BetaLayout />}>
            <Route index element={<BetaLandingPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(container.querySelector('.beta-landing')).toHaveClass('dev-home');
    const footer = screen.getByRole('contentinfo');
    for (const text of [
      MARKETING_USE_TEXT,
      ...(ANALYTICS_NOTICE_TEXT === null ? [] : [ANALYTICS_NOTICE_TEXT]),
      'support@ranikunlabs.com',
    ]) {
      expect(footer).toHaveTextContent(text);
      expect(container.textContent!.split(text)).toHaveLength(2);
    }
    // 통계를 쓰지 않으면(null) 통계 문장이 남지 않는다.
    expect(/방문 통계/.test(footer.textContent!)).toBe(ANALYTICS_NOTICE_TEXT !== null);
    expect(within(footer).getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.privacy,
    );
    expect(within(footer).getByRole('link', { name: '이용약관' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.terms,
    );
    expect(container.innerHTML).not.toMatch(/mailto:/);
    const addresses = container.innerHTML.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
    expect(new Set(addresses)).toEqual(new Set(['support@ranikunlabs.com']));
  });
});

describe('Dev AI home (states that change the copy)', () => {
  afterEach(() => {
    vi.doUnmock('@/lib/beta-api/auth-session');
    vi.doUnmock('@/constants/service-open');
    vi.doUnmock('@/constants/document-hub-open');
    vi.doUnmock('@/lib/beta-api/google-login');
    vi.doUnmock('@/constants/availability');
    vi.resetModules();
  });

  async function renderReady(overrides: Record<string, unknown> = {}, google = false) {
    vi.resetModules();
    vi.doMock('@/lib/beta-api/auth-session', () => ({ DEVAI_LOGIN_TARGET: 'devai-auth:login' }));
    vi.doMock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));
    vi.doMock('@/lib/beta-api/google-login', () => ({ googleLoginAvailable: () => google }));
    vi.doMock('@/constants/availability', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/constants/availability')>();
      return { ...actual, ...overrides };
    });
    const { BetaLandingPage: ReadyLanding } = await import('@/pages/beta/BetaLandingPage');
    return render(
      <MemoryRouter>
        <ReadyLanding />
      </MemoryRouter>,
    );
  }

  it('shows manual saving and reuse only when the web hub is open', async () => {
    vi.doMock('@/constants/document-hub-open', () => ({ DOCUMENT_HUB_OPEN: true }));
    const { container } = await renderReady({});
    const story = within(section(container, 'deeper-title'));
    expect(story.getAllByRole('listitem')).toHaveLength(4);
    expect(story.getByText(/직접 저장하세요/)).toBeVisible();
    expect(story.getByText(/내년 봄/)).toBeVisible();
    expect(story.queryByText(/자동 저장|Claude에서 저장/)).toBeNull();
  });

  // 신청 접수가 열려 있어도 가입의 필수 입구로 보이면 안 된다(Open Beta).
  it.each(['preparing', 'available'] as const)(
    'links to sign-up, not to the application (application %s)',
    async (application) => {
      const { container } = await renderReady({ BETA_APPLICATION_AVAILABILITY: application });
      for (const name of ['무료로 시작하기', '가입하기']) {
        expect(screen.getByRole('link', { name })).toHaveAttribute('href', BETA_ROUTE_PATHS.signup);
      }
      expect(container.textContent).toContain(homeSignupMethod(false));
      expect(container.textContent).not.toMatch(/가입 준비 중|신청|Google/);
      const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
      expect(hrefs).not.toContain(BETA_ROUTE_PATHS.beta);
    },
  );

  it('says only the Claude connection is being prepared when sign-up is already open', async () => {
    const { container } = await renderReady();
    const hero = section(container, 'hero-title');
    expect(hero).toHaveTextContent('무료로 시작하기');
    expect(hero).toHaveTextContent('무료 오픈 베타. Claude 웹 연결은 준비 중');
    expect(hero).not.toHaveTextContent(/오픈 베타 준비 중|사용 가능/);
  });

  it('mentions Google sign-up only in a build where the Google button is shown', async () => {
    const { container } = await renderReady({}, true);
    expect(container.textContent).toContain('초대 없이, 이메일이나 Google 계정으로');
    expect(container.textContent).not.toContain('이메일 인증만으로');
  });

  it('switches every connection claim with the single feature status', async () => {
    const { container } = await renderReady({ V01_FEATURE_AVAILABILITY: 'available' });
    const { heroNote, momentsTitle, faqPlainAi, faqWhenUsed } = HOME_CONNECTION_COPY.available;
    for (const text of [heroNote.signupOpen, [momentsTitle], faqPlainAi, faqWhenUsed].map((parts) =>
      parts.join(' '),
    )) {
      expect(container.textContent).toContain(text);
    }
    expect(container.textContent).not.toMatch(/예정|준비하고/);
  });
});
