import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PageToc } from '@/components/beta/PageToc';

const ITEMS = [
  { id: 'one', label: '첫 절' },
  { id: 'two', label: '둘째 절' },
  { id: 'three', label: '셋째 절' },
];

// 각 절의 화면 위쪽 좌표(top)를 시험 중에 바꾼다.
const tops: Record<string, number> = {};

function mountSections() {
  for (const item of ITEMS) {
    const section = document.createElement('section');
    section.id = item.id;
    section.getBoundingClientRect = () => ({ top: tops[item.id] }) as DOMRect;
    document.body.appendChild(section);
  }
}

function currentLabel() {
  return screen
    .getAllByRole('link')
    .filter((a) => a.getAttribute('aria-current') !== null)
    .map((a) => a.textContent);
}

describe('PageToc current item', () => {
  beforeEach(() => {
    vi.stubGlobal('innerHeight', 1000);
    window.history.replaceState(null, '', '/');
    Object.assign(tops, { one: -500, two: 400, three: 900 });
    mountSections();
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('marks the pressed item at once and keeps it when scroll events follow the click', () => {
    render(<PageToc label="목차" items={ITEMS} />);
    fireEvent.click(screen.getByRole('link', { name: '둘째 절' }));
    expect(currentLabel()).toEqual(['둘째 절']);
    // 이동 뒤 스크롤 이벤트가 와도 기준선 규칙으로 앞 항목에 되돌리지 않는다.
    Object.assign(tops, { one: 0, two: 0, three: 900 });
    fireEvent.scroll(window);
    expect(currentLabel()).toEqual(['둘째 절']);
  });

  it('returns to the reading-line rule after a user input such as the wheel', async () => {
    render(<PageToc label="목차" items={ITEMS} />);
    fireEvent.click(screen.getByRole('link', { name: '셋째 절' }));
    // 주소 해시 변경(hashchange)은 다음 작업에서 온다. 이용자의 휠 입력은 그 뒤에 일어난다고 시험한다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    Object.assign(tops, { one: -500, two: 100, three: 500 });
    act(() => {
      fireEvent.wheel(window);
    });
    fireEvent.scroll(window);
    // 기준선(화면 높이의 30%, 300px)을 지난 마지막 절은 둘째 절이다. 스크롤 계산은 다음 프레임에 한다.
    await waitFor(() => expect(currentLabel()).toEqual(['둘째 절']));
  });

  it('marks the item in the address hash on first render', () => {
    window.history.replaceState(null, '', '/#two');
    render(<PageToc label="목차" items={ITEMS} />);
    expect(currentLabel()).toEqual(['둘째 절']);
  });

  it.each(['/#%E0%', '/#%', '/#100%'])('does not throw on a malformed hash %s', (url) => {
    window.history.replaceState(null, '', url);
    expect(() => render(<PageToc label="목차" items={ITEMS} />)).not.toThrow();
    expect(currentLabel()).toEqual(['첫 절']);
  });

  it('drops the pin on back navigation to a URL without the hash and picks by position', async () => {
    render(<PageToc label="목차" items={ITEMS} />);
    fireEvent.click(screen.getByRole('link', { name: '셋째 절' }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    window.history.replaceState(null, '', '/');
    Object.assign(tops, { one: -500, two: 100, three: 500 });
    act(() => {
      fireEvent.popState(window);
    });
    await waitFor(() => expect(currentLabel()).toEqual(['둘째 절']));
  });

  it('recalculates on resize when nothing is pinned', async () => {
    render(<PageToc label="목차" items={ITEMS} />);
    expect(currentLabel()).toEqual(['첫 절']);
    Object.assign(tops, { one: -500, two: 100, three: 500 });
    fireEvent(window, new Event('resize'));
    await waitFor(() => expect(currentLabel()).toEqual(['둘째 절']));
  });

  it('keeps the pinned item through a resize', async () => {
    render(<PageToc label="목차" items={ITEMS} />);
    fireEvent.click(screen.getByRole('link', { name: '셋째 절' }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    Object.assign(tops, { one: -500, two: 100, three: 500 });
    fireEvent(window, new Event('resize'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(currentLabel()).toEqual(['셋째 절']);
  });

  it.each([
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
  ])(
    'a modified or middle click %o opens elsewhere and leaves this tab current item alone',
    (init) => {
      render(<PageToc label="목차" items={ITEMS} />);
      fireEvent.click(screen.getByRole('link', { name: '셋째 절' }), init);
      expect(currentLabel()).toEqual(['첫 절']);
    },
  );
});
