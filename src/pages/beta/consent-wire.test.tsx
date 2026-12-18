// RPL-446: 인증 스위치가 켜졌으므로(2026-12-18) 이 파일의 기존 계약 시험(꺼짐 경로: 3개 값 진입·기존 보관소·준비 중 문구)을
// 꺼짐으로 고정한다. 켜짐 경로는 devai-auth-flow.enabled.test.tsx·consent-entry.scope.test.ts가 따로 시험한다.
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

// 동의 화면 기본 연결(로그인 Bearer -> 동의 API) 검증. 모든 값은 합성이다.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OAuthConsentPage, type VerifiedConsentRequest } from '@/pages/beta/OAuthPages';
import { parseConsentEntry } from '@/lib/beta-api/consent-entry';
import { clearAccessToken, getAccessToken, setAccessToken } from '@/lib/beta-api/session';

const ENTRY = { clientId: 'c1', interactionUid: 'u1', bindingHash: 'f'.repeat(64) };
const NONCE = 'N'.repeat(43);
const CONSENT_TOKEN = 'synthetic-consent-token-XYZ';
const BEARER_A = 'synthetic-bearer-A';
const BEARER_B = 'synthetic-bearer-B';
const TARGETS = {
  confirmUrl: 'https://api.example.test/consent/confirm',
  tokenUrl: 'https://api.example.test/consent/token',
};
const OAUTH = 'https://oauth.example.test';
const verified: VerifiedConsentRequest = { appName: '합성 앱', permissions: ['synthetic-read'] };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function okFetch() {
  return vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/token')
      ? json(200, { consentToken: CONSENT_TOKEN, expiresIn: 60 })
      : json(200, { nonce: NONCE, expiresAt: 1_800_000_000 }),
  );
}

function Where() {
  const l = useLocation();
  return <p data-testid="where">{`${l.pathname}${l.search}`}</p>;
}

function renderPage(props: {
  fetchImpl: typeof fetch;
  targets?: typeof TARGETS | { confirmUrl: null; tokenUrl: null };
  navigateTo?: (u: string) => void;
}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/oauth/consent', state: { consentEntry: ENTRY } }]}>
      <Routes>
        <Route
          path="/oauth/consent"
          element={
            <OAuthConsentPage
              request={verified}
              submitTarget={null}
              consentTargets={props.targets ?? TARGETS}
              oauthHost={OAUTH}
              fetchImpl={props.fetchImpl}
              navigateTo={props.navigateTo ?? (() => {})}
            />
          }
        />
        <Route path="/login" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => clearAccessToken());
afterEach(() => {
  cleanup();
  clearAccessToken();
  vi.restoreAllMocks();
});

describe('consent screen wiring (FAIL->PASS: 기본 연결 없으면 실패)', () => {
  it('issues a token then confirms once and navigates with the nonce', async () => {
    setAccessToken(BEARER_A);
    const fetchImpl = okFetch();
    const navigateTo = vi.fn();
    renderPage({ fetchImpl, navigateTo });
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(navigateTo).toHaveBeenCalledWith(`${OAUTH}/oauth/login/callback?nonce=${NONCE}`);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const [tokenCall, confirmCall] = fetchImpl.mock.calls;
    expect(tokenCall![0]).toBe(TARGETS.tokenUrl);
    expect(JSON.parse(String(tokenCall![1]!.body))).toEqual({
      clientId: 'c1',
      interactionUid: 'u1',
    });
    expect(confirmCall![0]).toBe(TARGETS.confirmUrl);
    expect(JSON.parse(String(confirmCall![1]!.body))).toEqual({
      ...ENTRY,
      consentToken: CONSENT_TOKEN,
    });
    for (const call of fetchImpl.mock.calls) {
      expect((call[1]!.headers as Record<string, string>).Authorization).toBe(`Bearer ${BEARER_A}`);
    }
  });

  it('401 clears the token and guides to login with a G3-valid entry query', async () => {
    setAccessToken(BEARER_A);
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }));
    renderPage({ fetchImpl });
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    const link = await screen.findByRole('link', { name: '로그인하러 가기' });
    expect(getAccessToken()).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const href = link.getAttribute('href')!;
    const parsed = parseConsentEntry(href.slice(href.indexOf('?')));
    expect(parsed).toEqual({ kind: 'ok', entry: ENTRY });
    expect(href).not.toContain(CONSENT_TOKEN);
    expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
    fireEvent.click(link);
    expect(screen.getByTestId('where').textContent).toMatch(/^\/login\?/);
  });

  it('re-issues the consent token when the Bearer changed during the call', async () => {
    setAccessToken(BEARER_A);
    let tokenCalls = 0;
    const fetchImpl = vi.fn<typeof fetch>(async (url) => {
      if (String(url).endsWith('/token')) {
        tokenCalls += 1;
        // 첫 발급 직후 다른 로그인이 Bearer를 바꾼다.
        if (tokenCalls === 1) queueMicrotask(() => setAccessToken(BEARER_B));
        return json(200, { consentToken: `${CONSENT_TOKEN}-${tokenCalls}`, expiresIn: 60 });
      }
      return json(200, { nonce: NONCE, expiresAt: 1_800_000_000 });
    });
    const navigateTo = vi.fn();
    renderPage({ fetchImpl, navigateTo });
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
    // 낡은 토큰으로 확인 요청을 보내지 않았고, 토큰도 지우지 않았다.
    expect(getAccessToken()).toBe(BEARER_B);
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    const bodies = fetchImpl.mock.calls.map((c) => String(c[1]!.body));
    expect(bodies.filter((b) => b.includes(`${CONSENT_TOKEN}-1`))).toHaveLength(0);
    expect(bodies.some((b) => b.includes(`${CONSENT_TOKEN}-2`))).toBe(true);
  });
});

describe('consent screen wiring (회귀 보호)', () => {
  it('makes no network call with null targets and keeps the preparing state', () => {
    setAccessToken(BEARER_A);
    const fetchImpl = vi.fn<typeof fetch>();
    renderPage({ fetchImpl, targets: { confirmUrl: null, tokenUrl: null } });
    const allow = screen.getByRole('button', { name: '허용하기 · 준비 중' });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: '로그인하러 가기' })).toBeNull();
  });

  it('without a Bearer shows login guidance and sends nothing', () => {
    const fetchImpl = vi.fn<typeof fetch>();
    renderPage({ fetchImpl });
    expect(screen.getByRole('link', { name: '로그인하러 가기' })).toBeVisible();
    const allow = screen.getByRole('button', { name: '허용하기' });
    expect(allow).toBeDisabled();
    fireEvent.click(allow);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('leaves no token, nonce or Bearer in storage, console or DOM', async () => {
    setAccessToken(BEARER_A);
    const logs = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'debug'),
    ];
    const navigateTo = vi.fn();
    const { container } = renderPage({ fetchImpl: okFetch(), navigateTo });
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalled());
    const secrets = [NONCE, CONSENT_TOKEN, BEARER_A];
    const dump = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    const html = container.innerHTML + document.cookie;
    const logged = JSON.stringify(logs.flatMap((s) => s.mock.calls));
    for (const secret of secrets) {
      expect(dump).not.toContain(secret);
      expect(html).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
  });
});
