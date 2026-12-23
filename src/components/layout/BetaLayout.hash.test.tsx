import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

// 전문 고지는 신청 화면에만 있고, 신청 화면은 접수를 다시 열 때만 보인다(RPL-626). 그래서 접수 열림으로 고정한다.
vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
});

// 주소로 해시(#notice-title)를 직접 열면 대상으로 스크롤하고, 대상 제목에 포커스를 옮긴다.
describe('direct hash navigation to the apply page notice', () => {
  let scrolled: Element[];
  const original = Element.prototype.scrollIntoView;

  beforeEach(() => {
    scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this as Element);
    };
    window.history.replaceState(null, '', '/beta#notice-title');
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = original;
  });

  it('scrolls the notice heading into view on a direct load', () => {
    render(
      <MemoryRouter initialEntries={['/beta#notice-title']}>
        <AppRouter />
      </MemoryRouter>,
    );
    const heading = screen.getByRole('heading', { name: '신청 안내와 개인정보' });
    expect(heading.id).toBe('notice-title');
    expect(scrolled).toContain(heading);
  });

  it('moves keyboard focus to the notice heading', () => {
    render(
      <MemoryRouter initialEntries={['/beta#notice-title']}>
        <AppRouter />
      </MemoryRouter>,
    );
    expect(document.getElementById('notice-title')).toHaveFocus();
  });
});
