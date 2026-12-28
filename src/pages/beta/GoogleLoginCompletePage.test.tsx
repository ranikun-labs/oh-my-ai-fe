// Google 로그인 완료 페이지 분기(RPL-557). 성공·동의 복귀·email_in_use·not_granted·잘못된 쿼리·스위치 꺼짐을 합성 값으로 시험한다.
// 가입이 열린 빌드를 시험한다. 닫힌 빌드는 constants/signup-switch.test.tsx에 있다.
vi.mock('@/constants/signup-open', () => ({ SIGNUP_OPEN: true }));

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import { GoogleLoginCompletePage } from '@/pages/beta/GoogleLoginCompletePage';

const HASH = 'c'.repeat(64);
const ENTRY_QUERY = `clientId=client_1&interactionUid=uid-1&bindingHash=${HASH}&scope=docs%3Aread`;

function ConsentProbe() {
  const state = useLocation().state as { consentEntry?: unknown } | null;
  return <p data-testid="consent-probe">{JSON.stringify(state?.consentEntry ?? null)}</p>;
}

function renderComplete(path: string, restore: () => Promise<boolean>, available = true) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/login/google/complete"
          element={<GoogleLoginCompletePage restore={restore} available={available} />}
        />
        <Route path="/oauth/consent" element={<ConsentProbe />} />
        <Route path="/login" element={<p>로그인 화면</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Google 로그인 완료 페이지', () => {
  afterEach(() => {
    cleanup();
  });

  it('성공하고 동의 진입값이 없으면 로그인 완료 안내를 보인다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete', restore);
    expect(await screen.findByText(/로그인했어요/)).toBeInTheDocument();
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it('성공하고 동의 진입값이 있으면 기존 동의 화면으로 넘기고 값은 state로만 전달한다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete(`/login/google/complete?${ENTRY_QUERY}`, restore);
    const probe = await screen.findByTestId('consent-probe');
    expect(JSON.parse(probe.textContent ?? 'null')).toEqual({
      clientId: 'client_1',
      interactionUid: 'uid-1',
      bindingHash: HASH,
      scope: 'docs:read',
    });
  });

  it('email_in_use면 가입 방법을 단정하지 않는 안내와 로그인 링크를 보이고 복구 요청을 보내지 않는다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?error=email_in_use', restore);
    expect(await screen.findByText('이미 가입된 계정이 있습니다')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute('href', '/login');
    expect(restore).not.toHaveBeenCalled();
  });

  it('not_granted면 자격 안내와 가입 링크를 보인다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?error=not_granted', restore);
    expect(await screen.findByText('아직 이용할 수 없어요')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '이메일로 회원가입' })).toHaveAttribute(
      'href',
      '/beta/signup',
    );
    expect(restore).not.toHaveBeenCalled();
  });

  it('그 밖의 error 값은 일반 오류로 보이고 원문은 화면에 쓰지 않는다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?error=google_denied', restore);
    expect(await screen.findByText('Google 로그인을 마치지 못했어요')).toBeInTheDocument();
    expect(screen.queryByText(/google_denied/)).toBeNull();
    expect(restore).not.toHaveBeenCalled();
  });

  // 원인이 달라도 같은 화면이다. 한 원인으로 단정하지 않고, 화면 안에서 나갈 길을 준다.
  it.each(['invalid_state', 'google_denied', 'general_error'])(
    '일반 오류(%s)는 로그인·회원가입 링크를 주고 원인을 단정하지 않는다',
    (code) => {
      const { container } = renderComplete(
        `/login/google/complete?error=${code}`,
        async () => true,
      );
      expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute(
        'href',
        '/login',
      );
      expect(screen.getByRole('link', { name: '이메일로 회원가입' })).toHaveAttribute(
        'href',
        '/beta/signup',
      );
      expect(container).toHaveTextContent(
        '지금 새 가입을 받지 않거나, 지원하지 않는 이메일이거나, 일시적인 문제일 수 있어요',
      );
      expect(container).not.toHaveTextContent('연결 오류');
    },
  );

  it('복구에 실패하면 일반 오류를 보인다', async () => {
    renderComplete('/login/google/complete', async () => false);
    expect(await screen.findByText('Google 로그인을 마치지 못했어요')).toBeInTheDocument();
  });

  it('실패 화면의 탭 제목은 Google 로그인 실패 제목이다', async () => {
    renderComplete('/login/google/complete?error=general_error', async () => true);
    expect(await screen.findByText('Google 로그인을 마치지 못했어요')).toBeInTheDocument();
    expect(document.title).toBe('Google 로그인을 마치지 못했어요 · Dev AI');
  });

  it('동의 진입값이 잘못되면 연결을 처음부터 다시 하라고 안내하고 복구하지 않는다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?clientId=bad%20value&unknown=1', restore);
    expect(await screen.findByText('연결 요청 정보가 올바르지 않아요')).toBeInTheDocument();
    expect(restore).not.toHaveBeenCalled();
  });

  // 서버 오류 코드 5종. 서버는 동의 진입값을 알면 error와 함께 붙인다. 두 모양 모두 같은 안내여야 한다.
  it.each([
    ['invalid_state', 'Google 로그인을 마치지 못했어요', '로그인 화면에서 다시 시도해 주세요'],
    ['google_denied', 'Google 로그인을 마치지 못했어요', '로그인 화면에서 다시 시도해 주세요'],
    ['general_error', 'Google 로그인을 마치지 못했어요', '로그인 화면에서 다시 시도해 주세요'],
    ['email_in_use', '이미 가입된 계정이 있습니다', '기존 방법으로 로그인하세요'],
    ['not_granted', '아직 이용할 수 없어요', '이메일 인증을 마쳤는지 먼저 확인해 주세요'],
  ])('오류 코드 %s는 제목과 다음 행동을 보이고 복구하지 않는다', (code, title, next) => {
    for (const query of [`error=${code}`, `${ENTRY_QUERY}&error=${code}`]) {
      const restore = vi.fn(async () => true);
      const { container } = renderComplete(`/login/google/complete?${query}`, restore);
      expect(screen.getByText(title)).toBeInTheDocument();
      expect(container).toHaveTextContent(next);
      expect(container).not.toHaveTextContent(code);
      expect(screen.queryByTestId('consent-probe')).toBeNull();
      expect(restore).not.toHaveBeenCalled();
      cleanup();
    }
  });

  // 위조된 쿼리는 성공으로 처리하지 않고, 받은 값을 화면에 쓰지 않는다.
  it.each([
    ['빈 error', 'error='],
    ['HTML이 든 error', `error=${encodeURIComponent('<img src=x onerror=alert(1)>')}`],
    ['대소문자가 다른 error', 'error=EMAIL_IN_USE'],
    ['성공을 흉내 낸 값', 'success=true'],
    ['토큰을 넣은 값', 'accessToken=forged-token'],
    ['scope가 빠진 진입값', ENTRY_QUERY.replace('&scope=docs%3Aread', '')],
    ['중복된 진입값', `${ENTRY_QUERY}&clientId=other`],
    ['다른 이동 주소를 더한 진입값', `${ENTRY_QUERY}&next=https%3A%2F%2Fevil.example.test`],
  ])('위조된 쿼리(%s)는 복구와 동의 이동 없이 오류 안내로 끝난다', (_label, query) => {
    const restore = vi.fn(async () => true);
    const { container } = renderComplete(`/login/google/complete?${query}`, restore);
    expect(container).toHaveTextContent(
      /Google 로그인을 마치지 못했어요|연결 요청 정보가 올바르지 않아요/,
    );
    expect(container).not.toHaveTextContent(/onerror|forged-token|evil|EMAIL_IN_USE/);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByTestId('consent-probe')).toBeNull();
    expect(restore).not.toHaveBeenCalled();
  });

  it('스위치가 꺼져 있으면 복구 요청 없이 준비 중 안내만 보인다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete', restore, false);
    await waitFor(() => expect(screen.getByText(/아직 열리지 않았어요/)).toBeInTheDocument());
    expect(restore).not.toHaveBeenCalled();
  });
});
