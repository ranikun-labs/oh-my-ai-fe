import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

// 테스트에서만 기능을 켠 설정을 쓴다. 가짜 값이다. 운영 상수는 건드리지 않는다.
vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>();
  return {
    ...actual,
    DISCONNECT_CONFIG: {
      enabled: true,
      clientId: 'client-dev-ai',
      oauthHost: 'https://oauth.example.test',
      startPath: '/disconnect/start',
      consumePath: '/disconnect/consume',
      handoffOrigin: 'https://api.devai.ranikunlabs.com',
    },
  };
});

const KEY_STORAGE = 'omai.disconnect.session';

function renderAt(hash: string) {
  window.history.replaceState(null, '', `/oauth/disconnect${hash}`);
  return render(
    <MemoryRouter initialEntries={['/oauth/disconnect']}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('#retry on the return page (NEW-MAJOR-1)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('without a stored key: no write and no key creation, goes to /connect#disconnect', async () => {
    renderAt('#retry');
    expect(await screen.findByRole('heading', { name: '평소 쓰는 AI에 연결해요' })).toBeVisible();
    expect(window.sessionStorage.getItem(KEY_STORAGE)).toBeNull();
    expect(window.location.hash).toBe('');
  });

  it('with a stored key: does not move by itself, shows the retry button, and the click restarts ① with the stored key', async () => {
    const stored = JSON.stringify({ disconnectKey: 'stored-key-1', startedAt: 1_800_000_000 });
    window.sessionStorage.setItem(KEY_STORAGE, stored);
    renderAt('#retry');
    const button = await screen.findByRole('button', { name: '다시 시도' });
    expect(window.location.hash).toBe('');
    expect(window.sessionStorage.getItem(KEY_STORAGE)).toBe(stored);
    fireEvent.click(button);
    const after = JSON.parse(window.sessionStorage.getItem(KEY_STORAGE)!);
    expect(after.disconnectKey).toBe('stored-key-1');
    expect(after.startedAt).not.toBe(1_800_000_000);
  });
});
