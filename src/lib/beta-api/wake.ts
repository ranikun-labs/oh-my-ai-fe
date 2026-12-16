// Core 서버 깨우기(Wake)와 준비 확인(Ready). 정본: Jira RPL-521 코멘트 11571(Owner 결정).
// - 202 응답은 기동 완료가 아니다. 준비 여부는 ready 응답 본문의 ready === true로만 판단한다(fail closed).
// - Wake는 한 대기당 1회만 보낸다. 이후 상태 조회는 ready만 부른다.
// - wake·ready 요청은 본문과 인증 헤더가 없다. 토큰·비밀번호·nonce·disconnectKey는 이 요청에 쓰지 않는다.
// - 기능 플래그가 꺼져 있거나 Origin이 승인 값이 아니면 transport를 만들지 않는다(요청 0건).
// - ready 응답 필드 이름, DB 포함 여부, 조회 간격은 Infra Wake PR 확정 전이라 UNKNOWN이다. 확정되면 Delta로 맞춘다.
import {
  DISCONNECT_TIMEOUT_MS,
  parseHandoffOrigin,
  type FetchLike,
} from '@/lib/beta-api/disconnect-handoff';

// 기능 플래그. 켜기 전까지 false다.
export const WAKE_FLOW_ENABLED = false;

// 경로 상수는 두 개뿐이다(Core 계약).
export const WAKE_PATH = '/api/v1/auth/wake';
export const READY_PATH = '/api/v1/auth/ready';

// 기동 약 8.4분을 덮도록 대기 상한은 9분이다. 상한은 wake 응답을 받은 뒤부터 잰다.
export const WAKE_WAIT_MAX_MS = 9 * 60_000;
export const WAKE_FAST_POLL_MS = 3_000;
export const WAKE_SLOW_POLL_MS = 5_000;
// 이 시간(30초)이 지나면 조회 간격을 느리게 바꾼다.
export const WAKE_SLOW_AFTER_MS = 30_000;

export type WakeCall = { kind: 'accepted' } | { kind: 'rate_limited' } | { kind: 'error' };
// Infra 확정 계약: ready 응답은 {"ready":bool,"gateway":stage,"core":stage}다.
// ready만 판정에 쓴다. gateway·core는 상태 표시용이며, 모르는 값은 null로 두고 실패로 보지 않는다.
export type Stage = 'stopped' | 'starting' | 'ready';
export type ReadyCall =
  | { kind: 'ready' }
  | { kind: 'not_ready'; gateway?: Stage | null; core?: Stage | null }
  | { kind: 'rate_limited' }
  | { kind: 'error' };

export interface WakeTransport {
  wake(signal: AbortSignal): Promise<WakeCall>;
  ready(signal: AbortSignal): Promise<ReadyCall>;
}

// waited는 최초 ready 확인이 false·오류여서 기동 대기를 거쳤는지를 뜻한다.
export type WaitOutcome =
  | { kind: 'ready'; waited: boolean }
  | { kind: 'rate_limited' }
  | { kind: 'retry' }
  | { kind: 'timeout' }
  | { kind: 'cancelled' };

export interface WakeTransportOptions {
  fetch: FetchLike;
  approvedOrigin: string | null;
  enabled?: boolean;
  timeoutMs?: number;
}

function classifyWake(res: Response): WakeCall {
  if (res.status === 429) return { kind: 'rate_limited' };
  if (res.status >= 200 && res.status < 300) return { kind: 'accepted' };
  return { kind: 'error' };
}

const STAGES: readonly string[] = ['stopped', 'starting', 'ready'];
function stageOf(value: unknown): Stage | null {
  return typeof value === 'string' && STAGES.includes(value) ? (value as Stage) : null;
}

// 판정은 ready === true만 본다. gateway·core는 표시용으로만 읽고, 모르는 값은 null이다.
// 오류 문구나 본문 전체는 결과에 담지 않는다.
async function classifyReady(res: Response): Promise<ReadyCall> {
  if (res.status === 429) return { kind: 'rate_limited' };
  if (res.status < 200 || res.status >= 300) return { kind: 'error' };
  if (res.status !== 200) return { kind: 'not_ready' };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { kind: 'not_ready' };
  }
  const record = body as { ready?: unknown; gateway?: unknown; core?: unknown } | null;
  if (record?.ready === true) return { kind: 'ready' };
  return { kind: 'not_ready', gateway: stageOf(record?.gateway), core: stageOf(record?.core) };
}

// 플래그가 꺼졌거나 Origin이 승인 값이 아니면 null이다. 호출자는 null이면 요청을 보내지 않는다.
export function createWakeTransport(opts: WakeTransportOptions): WakeTransport | null {
  if ((opts.enabled ?? WAKE_FLOW_ENABLED) !== true) return null;
  const origin = parseHandoffOrigin(opts.approvedOrigin);
  if (origin === null) return null;
  const doFetch = opts.fetch;
  const timeoutMs = opts.timeoutMs ?? DISCONNECT_TIMEOUT_MS;

  // 응답 처리까지 시간 제한 안에 끝내고, 시간 초과·예외·외부 취소는 onFailure로 모은다.
  function call<T>(
    method: 'GET' | 'POST',
    path: string,
    parent: AbortSignal,
    onResponse: (res: Response) => Promise<T>,
    onFailure: T,
  ): Promise<T> {
    if (parent.aborted) return Promise.resolve(onFailure);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let finish: () => void = () => undefined;
    const settled = new Promise<T>((resolve) => {
      finish = () => {
        controller.abort();
        resolve(onFailure);
      };
      timer = setTimeout(finish, timeoutMs);
      parent.addEventListener('abort', finish, { once: true });
    });
    const work = Promise.resolve()
      .then(() =>
        doFetch(origin + path, {
          method,
          // 쿠키·Referer·본문·인증 헤더를 보내지 않는다. 리다이렉트는 따르지 않는다.
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        }),
      )
      .then(onResponse)
      .catch(() => onFailure);
    return Promise.race([work, settled]).finally(() => {
      clearTimeout(timer);
      parent.removeEventListener('abort', finish);
    });
  }

  return {
    wake: (signal) =>
      call('POST', WAKE_PATH, signal, async (res) => classifyWake(res), { kind: 'error' }),
    ready: (signal) => call('GET', READY_PATH, signal, classifyReady, { kind: 'error' }),
  };
}

export interface WaitDeps {
  transport: WakeTransport;
  // 테스트에서 가짜 시계와 가짜 대기를 넣는다.
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<boolean>;
}

export function defaultSleep(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve(false);
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

// 준비될 때까지 기다린다. 순서: ready 1회 → (준비 안 됨·오류면) wake 1회 → ready만 반복 조회.
// 5xx·네트워크 실패는 Gateway 0대일 때 터널 5xx로 나올 수 있어 준비 안 됨으로 본다.
export async function awaitServerReady(deps: WaitDeps, signal: AbortSignal): Promise<WaitOutcome> {
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? defaultSleep;
  const { transport } = deps;

  const first = await transport.ready(signal);
  if (signal.aborted) return { kind: 'cancelled' };
  if (first.kind === 'ready') return { kind: 'ready', waited: false };
  if (first.kind === 'rate_limited') return { kind: 'rate_limited' };

  // 준비 안 됨 또는 오류 뒤에만 기동 요청을 보낸다. 이 함수 안에서 wake는 한 번뿐이다.
  const woke = await transport.wake(signal);
  if (signal.aborted) return { kind: 'cancelled' };
  if (woke.kind === 'rate_limited') return { kind: 'rate_limited' };
  if (woke.kind === 'error') return { kind: 'retry' };

  const startedAt = now();
  for (;;) {
    const elapsed = now() - startedAt;
    // 9분 상한을 넘으면 무한 대기하지 않고 '준비 지연'으로 끝내 사용자가 다시 시도하게 한다.
    if (elapsed >= WAKE_WAIT_MAX_MS) return { kind: 'timeout' };
    const interval = elapsed < WAKE_SLOW_AFTER_MS ? WAKE_FAST_POLL_MS : WAKE_SLOW_POLL_MS;
    const slept = await sleep(Math.min(interval, WAKE_WAIT_MAX_MS - elapsed), signal);
    if (!slept || signal.aborted) return { kind: 'cancelled' };

    const poll = await transport.ready(signal);
    if (signal.aborted) return { kind: 'cancelled' };
    if (poll.kind === 'ready') return { kind: 'ready', waited: true };
    if (poll.kind === 'rate_limited') return { kind: 'rate_limited' };
    // 기동 중 일시 5xx·네트워크 오류는 대기를 끝내지 않는다. 9분 상한까지 같은 간격으로 계속 조회한다.
    // not_ready와 error 모두 다음 간격을 기다린다. wake는 다시 부르지 않는다.
  }
}
