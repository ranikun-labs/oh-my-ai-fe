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

  it('shows the four V0.1 features under one 출시 예정 section badge and never as available', () => {
    const { container } = renderGuide();
    const features = container.querySelector<HTMLElement>('section#features')!;
    expect(within(features).getAllByRole('heading', { level: 3 })).toHaveLength(4);
    expect(features.querySelector('h2 .beta-badge')).toHaveTextContent('V0.1 출시 예정');
    expect(container.textContent).not.toMatch(/사용 가능|연결 완료|대신 수행/);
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
        'Claude부터 지원하며 ChatGPT는 준비 중이에요. 준비되면 이곳에 단계를 추가해요.',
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
    expect(privacy).toHaveTextContent('신청 안내와 개인정보');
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
