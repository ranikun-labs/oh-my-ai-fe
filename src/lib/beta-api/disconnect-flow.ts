import { disconnectView, type DisconnectView } from '@/lib/beta-api/screens';

// 해제 흐름의 단계 상태 저장(m4). 순서: 최상위 이동 → 복귀 → Core → Lambda.
// disconnectKey와 단계는 sessionStorage에 세션별로 저장한다. 이 값은 보안 경계가 아니다(인증·결합은 서버 쪽 bindingHash가 맡는다).
export const DISCONNECT_STEPS = ['top_navigation', 'returned', 'core', 'lambda'] as const;
export type DisconnectStep = (typeof DISCONNECT_STEPS)[number];

const STORAGE_KEY = 'omai.beta.disconnect';

export interface DisconnectStored {
  disconnectKey: string;
  step: DisconnectStep;
}

export function readDisconnectStored(storage: Storage): DisconnectStored | null {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DisconnectStored>;
    if (typeof parsed.disconnectKey !== 'string') return null;
    if (!DISCONNECT_STEPS.includes(parsed.step as DisconnectStep)) return null;
    return { disconnectKey: parsed.disconnectKey, step: parsed.step as DisconnectStep };
  } catch {
    return null;
  }
}

export function writeDisconnectStored(storage: Storage, value: DisconnectStored): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(value));
}

// 미완료로 끝난 단계 기록을 지운다(m-3). 다음 실행은 시작 경로부터 다시 하므로 남길 이유가 없다.
// 진행 단계와 handoff만 지운다. disconnectKey는 Spec §7.2·§11.3에 따라 남긴다(m-04).
export function clearDisconnectStored(storage: Storage): void {
  const stored = readDisconnectStored(storage);
  if (stored === null) {
    storage.removeItem(STORAGE_KEY);
    return;
  }
  // 단계는 처음 값으로 되돌려 다음 실행이 시작 경로부터 다시 하게 한다(읽기 검증을 통과하도록 단계 값은 남긴다).
  writeDisconnectStored(storage, {
    disconnectKey: stored.disconnectKey,
    step: DISCONNECT_STEPS[0],
  });
}

// 해제 경로 두 개. 둘 중 하나라도 null이면 해제는 실행되지 않는다(m-3, RPL-464 확정 전).
export interface DisconnectPaths {
  start: string | null;
  complete: string | null;
}

// 서버 응답에서 '논리적 폐기 확인' 값을 읽는 필드 이름. 계약에서 아직 정해지지 않았다(미정).
// null이면 어떤 응답도 완료로 갈 수 없다(fail-closed). 호출자가 이 값을 직접 넘기지 않는다.
export const REVOCATION_FIELD: string | null = null;

export function readLogicalRevocation(body: unknown): boolean {
  if (REVOCATION_FIELD === null) return false;
  const value = (body as Record<string, unknown> | null)?.[REVOCATION_FIELD];
  return value === true;
}

export interface DisconnectDeps {
  storage: Storage;
  // 최상위 이동 뒤 복귀를 기다린다. 복귀하면 resolve한다.
  topNavigation: (disconnectKey: string) => Promise<void>;
  // Core 요청. 실패나 응답 없음은 null이다.
  core: (disconnectKey: string) => Promise<{ nonce: string; interactionUid: string } | null>;
  // OAuth Lambda 해제 요청. httpStatus는 응답 코드(없으면 null), body는 응답 본문이다.
  lambda: (input: {
    nonce: string;
    interactionUid: string;
  }) => Promise<{ httpStatus: number | null; body: unknown }>;
}

// 한 번 실행하면 시작 경로(최상위 이동)부터 다시 진행한다. 같은 disconnectKey로 재시도해도 이전 nonce·interaction은 재사용하지 않는다.
export async function runDisconnect(
  deps: DisconnectDeps,
  disconnectKey: string,
  paths: DisconnectPaths,
): Promise<DisconnectView> {
  // 경로가 정해지지 않았으면 아무것도 기록하지 않고 시작하지 않는다.
  if (!disconnectKey || paths.start === null || paths.complete === null) return 'incomplete';
  const view = await runSteps(deps, disconnectKey);
  // 완료가 아니면 단계 기록을 지운다(미완료 저장값 정리).
  if (view !== 'completed') clearDisconnectStored(deps.storage);
  return view;
}

async function runSteps(deps: DisconnectDeps, disconnectKey: string): Promise<DisconnectView> {
  writeDisconnectStored(deps.storage, { disconnectKey, step: 'top_navigation' });
  await deps.topNavigation(disconnectKey);
  // 복귀를 확인한 뒤에만 returned를 기록한다.
  writeDisconnectStored(deps.storage, { disconnectKey, step: 'returned' });

  writeDisconnectStored(deps.storage, { disconnectKey, step: 'core' });
  const handoff = await deps.core(disconnectKey);
  if (!handoff) return 'incomplete';

  writeDisconnectStored(deps.storage, { disconnectKey, step: 'lambda' });
  const result = await deps.lambda(handoff);
  return disconnectView({
    httpStatus: result.httpStatus,
    logicalRevocationConfirmed: readLogicalRevocation(result.body),
  });
}
