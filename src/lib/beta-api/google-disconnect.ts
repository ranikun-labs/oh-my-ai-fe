// Google로 가입한 이용자의 연결 해제가 어느 단계인지 나타내는 표시(인증 계약 M.7.6, O.5).
// Google과 OAuth 화면으로 이동하면 메모리가 사라지므로 이 표시만 세션 저장소에 둔다. 이메일·토큰·연결 값은 넣지 않는다.
// - login: '연결 끊기'를 위해 Google에 새로 로그인하러 갔다. 600초 동안만 인정한다.
// - google: 새 Google 로그인을 마치고 해제를 시작했다. 돌아온 화면은 session/refresh를 한 번 쓴다.
// - terms: 약관 재동의 화면에서 해제를 시작했다. 돌아온 화면은 해제 전용 토큰을 쓴다.
// 표시가 없으면 이메일 이용자의 절차이고, session/refresh를 부르지 않는다.
import { safeSessionStore } from '@/lib/beta-api/disconnect-browser';
import type { KeyValueStore } from '@/lib/beta-api/disconnect-handoff';
import { DISCONNECT_CONFIG, isDisconnectReady } from '@/lib/beta-api/disconnect-handoff';
import { googleLoginAvailable } from '@/lib/beta-api/google-login';

export const GOOGLE_DISCONNECT_STORAGE_KEY = 'omai.disconnect.google';
const LOGIN_TTL_SECONDS = 600;

export type GoogleDisconnectStep = 'login' | 'google' | 'terms';

// 해제와 Google은 같은 값(SERVICE_OPEN)으로 함께 열린다. 해제 설정이 비어 있으면 쓰지 않는다.
export const googleDisconnectAvailable = (): boolean =>
  isDisconnectReady(DISCONNECT_CONFIG) && googleLoginAvailable();

// store를 주면 그 저장소로 쓴다(시작 경로는 저장 실패를 알리는 저장소를 넘긴다).
export function setGoogleDisconnect(
  step: GoogleDisconnectStep,
  store: KeyValueStore = safeSessionStore(),
): void {
  store.setItem(
    GOOGLE_DISCONNECT_STORAGE_KEY,
    JSON.stringify({ step, at: Math.floor(Date.now() / 1000) }),
  );
}

export function clearGoogleDisconnect(): void {
  clearGoogleDisconnectIn(safeSessionStore());
}

// 시작 경로가 저장 실패를 알리는 저장소로 지울 때 쓴다.
export function clearGoogleDisconnectIn(store: KeyValueStore): void {
  store.removeItem(GOOGLE_DISCONNECT_STORAGE_KEY);
}

// 실패한 시작 뒤 남은 표시를 지운다. 지우기도 막히면 안내를 막지 않는다(표시는 다음 시작에서 덮어쓴다).
export function clearGoogleDisconnectQuietly(store: KeyValueStore): void {
  try {
    clearGoogleDisconnectIn(store);
  } catch {
    // 의도적으로 무시한다.
  }
}

export function readGoogleDisconnect(): GoogleDisconnectStep | null {
  if (!googleDisconnectAvailable()) return null;
  try {
    const raw = safeSessionStore().getItem(GOOGLE_DISCONNECT_STORAGE_KEY);
    const value = JSON.parse(raw ?? 'null') as { step?: unknown; at?: unknown } | null;
    if (value?.step === 'google' || value?.step === 'terms') return value.step;
    const age = Date.now() / 1000 - Number(value?.at);
    return value?.step === 'login' && age >= -1 && age <= LOGIN_TTL_SECONDS ? 'login' : null;
  } catch {
    return null;
  }
}
