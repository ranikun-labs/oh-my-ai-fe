import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('screen wiring with the feature flag OFF', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('shows no apply form while closed, so there is nothing to submit and zero network calls', () => {
    renderAt('/beta');
    expect(screen.queryByRole('form', { name: '무료 베타 신청 양식' })).toBeNull();
    expect(screen.queryByRole('button', { name: /신청/ })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('makes zero network calls when the invite accept button is pressed', () => {
    window.history.replaceState(null, '', '/invite#t=tok-wiring');
    renderAt('/invite');
    const accept = screen.getByRole('button', { name: /초대 수락/ });
    fireEvent.click(accept);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
