// RPL-446: 인증 스위치가 켜졌으므로(2026-12-18) 이 파일의 기존 계약 시험(꺼짐 경로: 3개 값 진입·기존 보관소·준비 중 문구)을
// 꺼짐으로 고정한다. 켜짐 경로는 devai-auth-flow.enabled.test.tsx·consent-entry.scope.test.ts가 따로 시험한다.
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

// 첫 연결이 끝나지 못했을 때 "Claude로 돌아가 다시 연결" 안내와, 성공처럼 보이지 않는지 확인한다. 모든 값은 합성이다.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { OAuthConsentPage } from '@/pages/beta/OAuthPages';
import { clearAccessToken, setAccessToken } from '@/lib/beta-api/session';

const ENTRY = { clientId: 'c1', interactionUid: 'u1', bindingHash: 'f'.repeat(64) };
const TARGETS = {
  confirmUrl: 'https://api.example.test/consent/confirm',
  tokenUrl: 'https://api.example.test/consent/token',
};

function renderPage(fetchImpl: typeof fetch, navigateTo = vi.fn()) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/oauth/consent', state: { consentEntry: ENTRY } }]}>
      <Routes>
        <Route
          path="/oauth/consent"
          element={
            <OAuthConsentPage
              request={{ appName: '합성 앱', permissions: ['synthetic-read'] }}
              submitTarget={null}
              consentTargets={TARGETS}
              oauthHost="https://oauth.example.test"
              fetchImpl={fetchImpl}
              navigateTo={navigateTo}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return navigateTo;
}

afterEach(() => {
  cleanup();
  clearAccessToken();
});

describe('첫 연결 실패 뒤 안내', () => {
  it('서버가 실패를 돌려주면 연결이 완료되지 않았다고 말하고 Claude로 돌아가 다시 연결하게 안내한다', async () => {
    setAccessToken('synthetic-bearer');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({}), { status: 500 }));
    const navigateTo = renderPage(fetchImpl as unknown as typeof fetch);
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('연결이 완료되지 않았어요.');
    expect(alert).toHaveTextContent('Claude로 돌아가 다시 연결해 주세요.');
    expect(navigateTo).not.toHaveBeenCalled();
    expect(screen.queryByText(/허용 확인을 마쳤어요/)).toBeNull();
  });

  it('거부하면 연결이 완료되지 않았다고 말하고 다시 연결하는 방법을 안내한다', async () => {
    setAccessToken('synthetic-bearer');
    const fetchImpl = vi.fn();
    renderPage(fetchImpl as unknown as typeof fetch);
    fireEvent.click(screen.getByRole('button', { name: '거부하기' }));
    const note = await screen.findByText(/허용하지 않기로 했어요/);
    expect(note).toHaveTextContent('연결은 완료되지 않았어요.');
    expect(note).toHaveTextContent('Claude로 돌아가 다시 연결해 주세요.');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
