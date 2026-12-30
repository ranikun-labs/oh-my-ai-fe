// 화면이 로그인 여부를 보일 때 읽는 값. 메뉴와 로그인 화면만 쓴다. 권한 판단에는 쓰지 않는다(서버가 정한다).
// 메모리에만 있어 새로 고치면 사라진다. 브라우저 저장소에는 남기지 않는다.
import { useSyncExternalStore } from 'react';
import { matchPath } from 'react-router';

import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { DEVAI_LOGIN_TARGET } from '@/lib/beta-api/auth-session';
import { rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';
import { canSerializeRefresh } from '@/lib/devai-auth/client';

// 로그아웃 요청이 끝나지 않았거나 실패했다. 서버의 로그인은 남아 있을 수 있어 계속 로그인된 것으로 보인다.
let logoutPending = false;
// 이 탭에서 로그아웃을 시도했거나 끝냈다. 로그인이 다시 확정될 때까지 자동 복원을 시작하지 않는다.
let loggedOutHere = false;
// 진행 중인 자동 복원(남은 로그인 확인). 끝나면 null이다.
let restoring: Promise<void> | null = null;
// 마지막 복원이 인증 거부가 아닌 이유로 끝났다(네트워크·시간 초과·요청 과다·서버 장애). 로그아웃과 구분해 다시 시도를 보인다.
let restoreFailed = false;
// 진행 중인 인증 처리(Google 가입 확정 등)의 개수. 0이 아니면 자동 복원을 시작하지 않는다(RPL-446 E-02).
let authSteps = 0;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

// 로그인이 확정된 뒤에는 이 탭의 로그아웃·실패 표식을 지운다. 화면이 구독 중이든 아니든 복원 시작 때마다 맞춘다.
function syncLoginFlags(): void {
  if (devAiAuth.getStatus() === 'signed_in') {
    loggedOutHere = false;
    restoreFailed = false;
  }
}

function setLogoutPending(value: boolean): void {
  logoutPending = value;
  notify();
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

// 복원 상태. 확인 중에는 '로그인'으로 단정하지 않고, 확인 실패는 로그아웃과 다르게 보인다(RPL-446).
export type RestoreView = 'signed_in' | 'checking' | 'failed' | 'signed_out';

export function restoreView(): RestoreView {
  if (isSignedIn()) return 'signed_in';
  if (restoring !== null) return 'checking';
  if (restoreFailed && !loggedOutHere) return 'failed';
  return 'signed_out';
}

// 미리 만든 HTML과 맞추려고 서버 첫 값은 로그아웃 상태다.
export const useRestoreView = (): RestoreView =>
  useSyncExternalStore(subscribe, restoreView, (): RestoreView => 'signed_out');

// 지금 로그인한 계정의 가린 표시. 클라이언트가 이미 아는 값이 없으면 null이다.
export function signedInAccount(): string | null {
  const token = devAiAuth.getAccessToken();
  return token === null ? null : devAiAuth.getAccountLabel(token);
}

// 남은 로그인을 자동으로 확인해도 되는 화면. 로그인·연결 요청·가입·코드·재설정·초대·신청·OAuth 동의는 뺀다.
// 이 화면들은 다른 계정 오인이나 새 로그인 쿠키를 늦은 갱신이 덮는 경합이 있어 제외한다.
export function restoresOn(pathname: string): boolean {
  const onPublic = [
    BETA_ROUTE_PATHS.landing,
    BETA_ROUTE_PATHS.connect,
    BETA_ROUTE_PATHS.guide,
    BETA_ROUTE_PATHS.privacy,
    BETA_ROUTE_PATHS.terms,
  ].some((path) => matchPath({ path, end: true }, pathname) !== null);
  if (onPublic) return true;
  return (
    DOCUMENT_HUB_OPEN && matchPath({ path: DOCUMENT_HUB_PATHS.home, end: false }, pathname) !== null
  );
}

// `/login` 등 화면이 남은 로그인을 한 번 확인한다. 실패는 알리지 않는다(/login은 조용히 입력칸을 둔다). 끝나면 풀리고, 절대 거부되지 않는다.
// 이 탭에서 로그아웃했으면 시작하지 않는다.
export function restoreQuietly(): Promise<void> {
  syncLoginFlags();
  if (DEVAI_LOGIN_TARGET === null || isSignedIn() || loggedOutHere) return Promise.resolve();
  if (restoring !== null) return restoring;
  restoreFailed = false;
  const run = devAiAuth
    .restoreSession()
    .then(
      () => undefined,
      () => undefined,
    )
    .then(() => {
      restoreFailed = !isSignedIn() && !loggedOutHere && devAiAuth.getRefreshIssue() !== null;
    })
    // 절대 거부되지 않는다는 계약을 지킨다. 이 단계의 오류는 실패 표시를 켜지 않고 삼킨다.
    .catch(() => undefined)
    .finally(() => {
      restoring = null;
      notify();
    });
  restoring = run;
  notify();
  return run;
}

// 허용 화면에서만, Web Locks가 있을 때만, 인증 처리가 없을 때만 자동 복원을 시작한다(RPL-446 E-01·E-02).
// 화면 함수(BetaLayout)가 아니라 여기서도 막아, 제외 화면에서 늦게 불려도 갱신 요청이 나가지 않게 한다.
function autoRestoreAllowed(pathname: string): boolean {
  return restoresOn(pathname) && canSerializeRefresh() && authSteps === 0;
}

// 허용 화면의 자동 복원. 제외 화면·Web Locks 없음·인증 처리 중이면 아무것도 하지 않는다. 화면 상태도 건드리지 않는다.
export function restoreOnPublicScreen(pathname: string): Promise<void> {
  if (!autoRestoreAllowed(pathname)) return Promise.resolve();
  return restoreQuietly();
}

// 확인 실패 화면의 '다시 시도'. 화면 이동마다 부르지 않고 사용자가 누를 때만 부른다. 허용 화면이 아니면 아무것도 하지 않는다.
export function retryRestore(pathname: string): Promise<void> {
  if (!autoRestoreAllowed(pathname)) return Promise.resolve();
  restoreFailed = false;
  notify();
  return restoreQuietly();
}

// 인증 처리(로그인·가입·Google 가입 확정 등) 동안 표시한다. 끝나면 개수를 되돌린다.
export async function withAuthStep<T>(run: () => Promise<T>): Promise<T> {
  authSteps += 1;
  try {
    return await run();
  } finally {
    authSteps -= 1;
  }
}

// 새 로그인을 보내기 전에 진행 중인 확인이 끝나기를 기다린다. 늦게 온 갱신 쿠키가 새 로그인 쿠키를 덮지 않게 한다.
// 진행 중인 확인이 없으면 null이다.
export const pendingRestore = (): Promise<void> | null => restoring;

export const canLogOut = DEVAI_LOGIN_TARGET !== null;

// 서버가 로그아웃을 확인했을 때만 ok다.
export async function logOut(): Promise<{ ok: true } | { ok: false; limited: string | null }> {
  // 이 탭의 자동 복원을 먼저 막는다. 진행 중인 복원 결과는 logout이 세대를 올려 버린다.
  loggedOutHere = true;
  restoreFailed = false;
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
