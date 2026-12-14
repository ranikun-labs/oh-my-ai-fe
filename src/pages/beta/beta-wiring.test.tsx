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

  it('makes zero network calls while the apply form is shown and the consent box is ticked', () => {
    renderAt('/beta');
    fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'a@b.c' } });
    fireEvent.change(screen.getByLabelText('이름'), { target: { value: '홍길동' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(screen.getByRole('form', { name: '무료 베타 신청 양식' }));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
  });

  it('makes zero network calls when the invite accept button is pressed', () => {
    window.history.replaceState(null, '', '/invite#t=tok-wiring');
    renderAt('/invite');
    const accept = screen.getByRole('button', { name: /초대 수락/ });
    fireEvent.click(accept);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
