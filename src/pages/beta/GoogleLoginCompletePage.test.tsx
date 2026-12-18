// Google 로그인 완료 페이지 분기(RPL-557). 성공·동의 복귀·email_in_use·not_granted·잘못된 쿼리·스위치 꺼짐을 합성 값으로 시험한다.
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

  it('email_in_use면 이메일 로그인 안내와 로그인 링크를 보이고 복구 요청을 보내지 않는다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?error=email_in_use', restore);
    expect(await screen.findByText('이미 이메일로 가입된 계정입니다')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute('href', '/login');
    expect(restore).not.toHaveBeenCalled();
  });

  it('not_granted면 기존 자격 안내와 신청 안내 링크를 보인다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?error=not_granted', restore);
    expect(await screen.findByText('이용 자격이 아직 확인되지 않았어요')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '무료 베타 신청 안내' })).toHaveAttribute(
      'href',
      '/beta',
    );
    expect(restore).not.toHaveBeenCalled();
  });

  it('그 밖의 error 값은 일반 오류로 보이고 원문은 화면에 쓰지 않는다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?error=google_denied', restore);
    expect(await screen.findByText('요청을 처리하지 못했어요')).toBeInTheDocument();
    expect(screen.queryByText(/google_denied/)).toBeNull();
    expect(restore).not.toHaveBeenCalled();
  });

  it('복구에 실패하면 일반 오류를 보인다', async () => {
    renderComplete('/login/google/complete', async () => false);
    expect(await screen.findByText('요청을 처리하지 못했어요')).toBeInTheDocument();
  });

  it('동의 진입값이 잘못되면 연결을 처음부터 다시 하라고 안내하고 복구하지 않는다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete?clientId=bad%20value&unknown=1', restore);
    expect(await screen.findByText('연결 요청 정보가 올바르지 않아요')).toBeInTheDocument();
    expect(restore).not.toHaveBeenCalled();
  });

  it('스위치가 꺼져 있으면 복구 요청 없이 준비 중 안내만 보인다', async () => {
    const restore = vi.fn(async () => true);
    renderComplete('/login/google/complete', restore, false);
    await waitFor(() => expect(screen.getByText(/아직 열리지 않았어요/)).toBeInTheDocument());
    expect(restore).not.toHaveBeenCalled();
  });
});
