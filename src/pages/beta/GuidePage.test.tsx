import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { GuidePage } from '@/pages/beta/GuidePage';

function renderGuide() {
  return render(
    <MemoryRouter>
      <GuidePage />
    </MemoryRouter>,
  );
}

describe('Dev AI usage guide (/guide)', () => {
  it('covers every required topic as a section', () => {
    renderGuide();
    for (const title of [
      'Dev AI는 무엇인가요',
      '무료 Beta 신청과 승인 절차',
      '가입과 로그인',
      'MCP 연결과 서버 주소 복사',
      'Claude에서 자연어로 쓰는 법',
      'V0.1 기능과 예시 (출시 예정)',
      '연결 해제와 오류 해결',
      '개인정보와 고객 지원',
    ]) {
      expect(screen.getByRole('heading', { name: title })).toBeVisible();
    }
  });

  it('marks V0.1 features as 출시 예정 and never as available', () => {
    const { container } = renderGuide();
    expect(container.textContent).not.toMatch(/사용 가능|지금 사용할 수 있어요|현재 제공/);
    expect(screen.getByRole('heading', { name: 'V0.1 기능과 예시 (출시 예정)' })).toBeVisible();
  });

  it('shows the support address from the notice constant and no personal address', () => {
    const { container } = renderGuide();
    const section = container.querySelector<HTMLElement>(
      'section[aria-labelledby="guide-support"]',
    );
    expect(within(section!).getByText(/support@ranikunlabs\.com/)).toBeVisible();
    const addresses = container.innerHTML.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
    expect(new Set(addresses)).toEqual(new Set(['support@ranikunlabs.com']));
  });

  it('has no external link, repository reference, or internal tool name', () => {
    const { container } = renderGuide();
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs.every((href) => href?.startsWith('/'))).toBe(true);
    expect(container.innerHTML).not.toMatch(/github\.com|oh-my-ai|README/i);
    expect(container.innerHTML).not.toMatch(
      /knowledge_resolve|harness_route|harness_procedure|harness_check/,
    );
  });

  it('uses the same three connection step names as the connect page', () => {
    const { container } = renderGuide();
    const steps = Array.from(
      container.querySelectorAll('section[aria-labelledby="guide-mcp"] ol > li'),
    ).map((li) => li.textContent ?? '');
    expect(steps.map((text) => text.split(':')[0])).toEqual([
      '서버 등록',
      '권한 허용',
      '첫 호출 확인',
    ]);
  });

  it('keeps the server address copy disabled while the flag is off', () => {
    const { container } = renderGuide();
    expect(container.textContent).toMatch(/지금은 서버 주소를 복사할 수 없어요/);
    expect(screen.queryByRole('button', { name: /복사/ })).toBeNull();
  });
});
