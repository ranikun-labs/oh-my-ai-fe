import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

// 이 파일은 기능 OFF를 시험한다. 운영 설정은 켜져 있으므로 테스트에서만 enabled를 끈다.
vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>();
  return {
    ...actual,
    DISCONNECT_CONFIG: { ...actual.DISCONNECT_CONFIG, enabled: false },
  };
});

// 기능 OFF에서 복귀 fragment는 ②·④로 가지 않고 준비 중으로 남는다.
describe('disconnect return page (feature OFF)', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    window.history.replaceState(
      null,
      '',
      '/oauth/disconnect#interactionUid=uid-1&bindingHash=' + 'a'.repeat(64),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('shows the not-ready copy, clears the fragment at once, and sends no request', async () => {
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      '지금은 연결 해제를 시작할 수 없어요.',
    );
    expect(window.location.hash).toBe('');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows no login form while OFF and sends nothing', () => {
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('never shows a completion message', async () => {
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    const status = await screen.findByRole('status');
    expect(status.textContent).not.toContain('완료');
    expect(document.querySelector('main')?.textContent ?? '').not.toContain('연결 해제가 완료');
  });
});

describe('disconnect return page: #retry and StrictMode (m1, key rules)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('#retry is removed from the address at once and the flow stays blocked while OFF', async () => {
    window.history.replaceState(null, '', '/oauth/disconnect#retry');
    render(
      <MemoryRouter initialEntries={['/oauth/disconnect']}>
        <AppRouter />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      '지금은 연결 해제를 시작할 수 없어요.',
    );
    expect(window.location.hash).toBe('');
  });

  it('keeps the result visible under StrictMode double effects (m1)', async () => {
    window.history.replaceState(
      null,
      '',
      '/oauth/disconnect#interactionUid=uid-1&bindingHash=' + 'a'.repeat(64),
    );
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/oauth/disconnect']}>
          <AppRouter />
        </MemoryRouter>
      </StrictMode>,
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      '지금은 연결 해제를 시작할 수 없어요.',
    );
    expect(window.location.hash).toBe('');
  });
});
