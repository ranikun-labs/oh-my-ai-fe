// 화면이 로그인 여부를 보일 때 읽는 값. 메뉴와 로그인 화면만 쓴다. 권한 판단에는 쓰지 않는다(서버가 정한다).
// 메모리에만 있어 새로 고치면 사라진다. 브라우저 저장소에는 남기지 않는다.
import { useSyncExternalStore } from 'react';

import { DEVAI_LOGIN_TARGET } from '@/lib/beta-api/auth-session';
import { rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';

// 로그아웃 요청이 끝나지 않았거나 실패했다. 서버의 로그인은 남아 있을 수 있어 계속 로그인된 것으로 보인다.
let logoutPending = false;
const listeners = new Set<() => void>();

function setLogoutPending(value: boolean): void {
  logoutPending = value;
  listeners.forEach((listener) => listener());
}

export const isSignedIn = (): boolean => logoutPending || devAiAuth.getStatus() === 'signed_in';

// 로그아웃이 진행 중이거나 실패해 아직 정리되지 않았는지. 문서 허브가 갱신 쿠키로 되살리기 전에 본다(RPL-633).
export const logoutUnsettled = (): boolean => logoutPending;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const stop = devAiAuth.subscribe((status) => {
    if (status === 'signed_in') logoutPending = false;
    listener();
  });
  return () => {
    listeners.delete(listener);
    stop();
  };
}

// 미리 만든 HTML과 첫 그리기는 항상 로그인 전 모양이다.
export const useSignedIn = (): boolean => useSyncExternalStore(subscribe, isSignedIn, () => false);

// 로그아웃 진행·실패는 로그인 여부가 그대로여도 따로 갱신한다.
export const useLogoutUnsettled = (): boolean =>
  useSyncExternalStore(subscribe, logoutUnsettled, () => false);

// 지금 로그인한 계정의 가린 표시. 클라이언트가 이미 아는 값이 없으면 null이다.
export function signedInAccount(): string | null {
  const token = devAiAuth.getAccessToken();
  return token === null ? null : devAiAuth.getAccountLabel(token);
}

let restoring: Promise<void> | null = null;

// `/login`을 열었을 때 남아 있는 로그인을 한 번 확인한다. 실패는 알리지 않는다. 끝나면 풀리고, 절대 거부되지 않는다.
export function restoreQuietly(): Promise<void> {
  if (DEVAI_LOGIN_TARGET === null || isSignedIn()) return Promise.resolve();
  restoring ??= devAiAuth
    .restoreSession()
    .then(
      () => undefined,
      () => undefined,
    )
    .finally(() => {
      restoring = null;
    });
  return restoring;
}

// 새 로그인을 보내기 전에 진행 중인 확인이 끝나기를 기다린다. 늦게 온 갱신 쿠키가 새 로그인 쿠키를 덮지 않게 한다.
// 진행 중인 확인이 없으면 null이다.
export const pendingRestore = (): Promise<void> | null => restoring;

export const canLogOut = DEVAI_LOGIN_TARGET !== null;

// 서버가 로그아웃을 확인했을 때만 ok다.
export async function logOut(): Promise<{ ok: true } | { ok: false; limited: string | null }> {
  setLogoutPending(true);
  try {
    const result = await devAiAuth.logout();
    if (result.kind === 'ok') {
      setLogoutPending(false);
      return { ok: true };
    }
    return { ok: false, limited: rateLimitTextOf(result) };
  } catch {
    return { ok: false, limited: null };
  }
}
