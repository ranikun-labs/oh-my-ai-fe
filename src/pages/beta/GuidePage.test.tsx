import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { GuidePage } from '@/pages/beta/GuidePage';

function renderGuide() {
  return render(
    <MemoryRouter>
      <GuidePage />
    </MemoryRouter>,
  );
}

const TOC_IDS = ['start', 'general', 'developer', 'features', 'connect-ai', 'support', 'privacy'];

describe('Dev AI guide (B+ structure)', () => {
  it('lists the table of contents in order and every anchor has a target section', () => {
    const { container } = renderGuide();
    const toc = container.querySelector<HTMLElement>('nav[aria-label="가이드 목차"]');
    expect(toc).not.toBeNull();
    const hrefs = Array.from(toc!.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(TOC_IDS.map((id) => `#${id}`));
    for (const id of TOC_IDS) {
      expect(container.querySelector(`section#${id}`)).not.toBeNull();
    }
  });

  it('shows the first request on top, then the start order before the table', () => {
    const { container } = renderGuide();
    const start = container.querySelector('section#start')!;
    const request = container.querySelector('.beta-req')!;
    const [steps, table] = ['ol', 'table'].map((name) => start.querySelector(name)!);
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(request.compareDocumentPosition(steps) & follows).toBeTruthy();
    expect(steps.compareDocumentPosition(table) & follows).toBeTruthy();
    // 연결하기 전에 복사만 하면 된다고 읽히지 않게 한다.
    expect(screen.getByText('연결을 마친 뒤 보낼 첫 요청')).toBeVisible();
    // 연결에 쓰이지 않는 로그인을 순서에 넣지 않는다.
    expect(start.querySelector('a[href="/login"]')).toBeNull();
    expect(screen.getByRole('link', { name: '연결 방법 보기' })).toHaveAttribute(
      'href',
      '/connect',
    );
  });

  it('has one h1 and never skips a heading level', () => {
    const { container } = renderGuide();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const levels = Array.from(container.querySelectorAll('h1, h2, h3, h4')).map((el) =>
      Number(el.tagName.slice(1)),
    );
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
    }
  });

  it('keeps MCP wording inside the developer section only', () => {
    const { container } = renderGuide();
    const outside = Array.from(container.querySelectorAll('section'))
      .filter((section) => section.id !== 'developer')
      .map((section) => section.textContent ?? '')
      .join(' ');
    expect(outside).not.toMatch(/MCP/);
    expect(container.querySelector('section#developer')!.textContent).toMatch(/MCP/);
  });

  it('shows the three deployed V0.1 features under one 출시 예정 section badge and never as available', () => {
    const { container } = renderGuide();
    const features = container.querySelector<HTMLElement>('section#features')!;
    expect(
      within(features)
        .getAllByRole('heading', { level: 3 })
        .map((el) => el.textContent),
    ).toEqual(['작업 경로', '절차', '검수 확인']);
    expect(container.textContent).not.toMatch(/문서 찾기|문서를 찾|가이드를 찾|네 기능/);
    expect(features.querySelector('h2 .beta-badge')).toHaveTextContent('V0.1 출시 예정');
    expect(container.textContent).not.toMatch(/사용 가능|연결 완료|대신 수행/);
  });

  it('uses only request examples that the deployed server answers, and marks the check as reference only', () => {
    const { container } = renderGuide();
    const examples = Array.from(container.querySelectorAll('.beta-req')).map((el) =>
      (el.textContent ?? '').trim(),
    );
    // 서버의 절차 연결 규칙으로 확인한 문장이다. 문장을 바꾸면 서버에서 결과가 나오는지 다시 확인한다.
    expect(examples).toEqual([
      '이 결정에 문제가 있는지 봐 줘.',
      '이 글을 한국어로 자연스럽게 다듬어 줘. 전문 용어와 숫자는 그대로 둬.',
      '이 회의 메모를 한국어로 자연스럽게 다듬어 줘. 결론, 결정 사항, 다음 할 일 순서로 써 줘.',
      '이 계획을 시니어 관점으로 검토해 줘.',
      '설계 리스크 검토해 줘.',
      '개발 진행 절차의 순서와 확인 항목을 알려 줘.',
      '개발 결과 보고 절차를 알려 줘.',
      '시니어 관점으로 검토해 줘.',
      '개발 결과 보고 절차를 알려 줘.',
      '이 개발 결과 보고가 Dev AI의 보고 형식을 갖췄는지 확인해 줘.',
    ]);
    // 구조 검사는 Dev AI의 개발 결과 보고 형식만 본다. 일반 보고서를 검사해 주는 것처럼 안내하지 않는다.
    expect(container.querySelector('section#general')!.textContent).not.toMatch(
      /구조|형식을 갖췄는지/,
    );
    expect(container.querySelector('section#features')).toHaveTextContent(
      'Dev AI의 개발 결과 보고 형식을 갖췄는지',
    );
    expect(container.querySelector('section#features')).toHaveTextContent(
      '목표 이어가기는 직접 요청할 때만 안내해요.',
    );
    expect(container.querySelector('section#features')).toHaveTextContent('참고용으로 확인해요');
  });

  it('asks to retry later without promising a server wake-up time', () => {
    const { container } = renderGuide();
    expect(container.querySelector('section#support')).toHaveTextContent(
      '서버 오류가 나오면 잠시 뒤 다시 시도해 주세요.',
    );
    expect(container.textContent).not.toMatch(/2분|깨어나/);
  });

  it('describes the current Claude connector order with the pre-registered OAuth client', () => {
    renderGuide();
    const panel = screen.getByRole('tabpanel');
    const steps = Array.from(panel.querySelectorAll('ol > li')).map((li) => li.textContent ?? '');
    expect(steps).toHaveLength(6);
    expect(steps[1]).toMatch(/커스텀 커넥터\(Custom connector\)/);
    expect(steps[2]).toMatch(/서버 주소를 넣고 계속\(Continue\)/);
    expect(steps[3]).toMatch(/OAuth를 고르고.*Your own OAuth client.*클라이언트 ID.*비워 둬요/);
    expect(steps[4]).toMatch(/연결\(Connect\).*로그인해 권한을 허용/);
    expect(within(panel).getByRole('link', { name: /Claude 커넥터 설정/ })).toHaveAttribute(
      'href',
      'https://claude.ai/customize/connectors',
    );
    expect(panel).toHaveTextContent('화면 표기는 다를 수 있어요');
    expect(panel).toHaveTextContent(/무료 계정은 커스텀 커넥터를 1개까지.*관리자가 먼저/);
    expect(panel).not.toHaveTextContent('고급 설정');
  });

  it('switches AI tabs with click and arrow keys, and shows the unverified notice for other AI', () => {
    renderGuide();
    const claude = screen.getByRole('tab', { name: 'Claude' });
    const other = screen.getByRole('tab', { name: '기타 AI' });
    expect(claude).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/새 대화에서 요청 예시를 보내/)).toBeVisible();

    fireEvent.click(other);
    expect(other).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByText(
        '지금은 Claude 웹 연결만 안내해요. Claude Code·Codex·ChatGPT는 준비 중이에요. 준비되면 이곳에 단계를 추가해요.',
      ),
    ).toBeVisible();

    fireEvent.keyDown(other, { key: 'ArrowLeft' });
    expect(claude).toHaveAttribute('aria-selected', 'true');
    expect(claude).toHaveAttribute('tabindex', '0');
    expect(other).toHaveAttribute('tabindex', '-1');
  });

  it('does not put the input form or any URL query in the guide', () => {
    const { container } = renderGuide();
    expect(container.querySelector('form')).toBeNull();
    expect(container.innerHTML).not.toMatch(/\?[a-z]+=/);
  });

  it('keeps the public-notice reference and the single support address without mailto', () => {
    const { container } = renderGuide();
    const privacy = container.querySelector<HTMLElement>('section#privacy')!;
    expect(privacy).toHaveTextContent('개인정보 처리방침에서 볼 수 있어요');
    expect(privacy).not.toHaveTextContent('신청');
    expect(privacy).toHaveTextContent('support@ranikunlabs.com');
    expect(container.innerHTML).not.toMatch(/mailto:/);
  });

  it('does not name internal tools, repositories, or the Jira/Confluence sources', () => {
    const { container } = renderGuide();
    expect(container.textContent).not.toMatch(
      /GitHub|oh-my-ai|README|Jira|Confluence|Identity|knowledge_resolve|harness_/i,
    );
  });
});

// R-m04: 기능 배지는 섹션 제목의 공통 배지 하나만 두고, 탭 aria-controls는 실제 존재하는 패널을 가리킨다.
describe('guide badges and tab panels', () => {
  it('keeps one shared badge in the features heading and no per-feature badge', () => {
    render(
      <MemoryRouter initialEntries={['/guide']}>
        <GuidePage />
      </MemoryRouter>,
    );
    const section = document.getElementById('features') as HTMLElement;
    expect(section.querySelectorAll('.beta-badge')).toHaveLength(1);
    expect(section.querySelector('h2 .beta-badge')).toHaveTextContent('V0.1 출시 예정');
    expect(section.querySelectorAll('.beta-status')).toHaveLength(0);
  });

  it('points every tab aria-controls at a panel that exists in the DOM', () => {
    render(
      <MemoryRouter initialEntries={['/guide']}>
        <GuidePage />
      </MemoryRouter>,
    );
    const tabs = screen.getAllByRole('tab');
    expect(tabs.length).toBeGreaterThan(1);
    for (const tab of tabs) {
      const panelId = tab.getAttribute('aria-controls');
      expect(panelId).not.toBeNull();
      expect(document.getElementById(panelId as string)).not.toBeNull();
    }
    const selected = tabs.find((t) => t.getAttribute('aria-selected') === 'true') as HTMLElement;
    const hiddenPanels = screen.getAllByRole('tabpanel', { hidden: true }).filter((p) => p.hidden);
    expect(hiddenPanels).toHaveLength(tabs.length - 1);
    expect(
      document.getElementById(selected.getAttribute('aria-controls') as string),
    ).not.toHaveAttribute('hidden');
  });
});

// 홈과 가이드의 기능 상태 문구는 V01_FEATURE_AVAILABILITY 하나로 함께 바뀐다.
describe('guide feature status', () => {
  afterEach(() => {
    vi.doUnmock('@/constants/availability');
    vi.resetModules();
  });

  it('drops every not-yet-available sentence when the single status becomes available', async () => {
    vi.resetModules();
    vi.doMock('@/constants/availability', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/constants/availability')>();
      return { ...actual, V01_FEATURE_AVAILABILITY: 'available' };
    });
    const { GuidePage: AvailableGuide } = await import('@/pages/beta/GuidePage');
    const { V01_FEATURE_COPY } = await import('@/constants/availability');
    const { container } = render(
      <MemoryRouter>
        <AvailableGuide />
      </MemoryRouter>,
    );
    for (const text of Object.values(V01_FEATURE_COPY.available)) {
      expect(container.textContent).toContain(text);
    }
    expect(container.textContent).not.toMatch(/출시 예정|아직 쓸 수 없어요|출시 후/);
  });

  it('suggests a direct request that the server rules connect', () => {
    const { container } = render(
      <MemoryRouter>
        <GuidePage />
      </MemoryRouter>,
    );
    expect(container.textContent).toContain('“Dev AI로 검토해 줘”');
    expect(container.textContent).not.toContain('Dev AI로 확인해 줘');
  });
});
