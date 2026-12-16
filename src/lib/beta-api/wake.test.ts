import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import {
  READY_PATH,
  WAKE_FAST_POLL_MS,
  WAKE_PATH,
  WAKE_SLOW_POLL_MS,
  WAKE_WAIT_MAX_MS,
  awaitServerReady,
  createWakeTransport,
  defaultSleep,
  type WakeTransport,
} from '@/lib/beta-api/wake';

const SECRETS = ['TOKEN-SECRET-1', 'PASSWORD-SECRET-2', 'NONCE-SECRET-3', 'KEY-SECRET-4'];

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

function transportWithFetch(fetch: ReturnType<typeof vi.fn>, timeoutMs?: number) {
  return createWakeTransport({
    fetch: fetch as unknown as (url: string, init: RequestInit) => Promise<Response>,
    approvedOrigin: APPROVED_BETA_API_ORIGIN,
    enabled: true,
    timeoutMs,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('wake transport: 요청 생성과 0건 조건', () => {
  it('builds no transport while the feature flag is OFF (default), so nothing is sent', () => {
    const fetch = vi.fn();
    const transport = createWakeTransport({
      fetch: fetch as never,
      approvedOrigin: APPROVED_BETA_API_ORIGIN,
    });
    expect(transport).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('builds no transport when the origin is null or not exactly the approved origin', () => {
    const fetch = vi.fn();
    for (const origin of [
      null,
      'https://api.devai.ranikunlabs.com/',
      'https://api.devai.ranikunlabs.com/x',
      'http://api.devai.ranikunlabs.com',
      'https://evil.example.test',
    ]) {
      expect(
        createWakeTransport({ fetch: fetch as never, approvedOrigin: origin, enabled: true }),
      ).toBeNull();
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends POST wake with no body, no headers, no credentials, and no redirect', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 202 }));
    const transport = transportWithFetch(fetch)!;
    await expect(transport.wake(new AbortController().signal)).resolves.toEqual({
      kind: 'accepted',
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${APPROVED_BETA_API_ORIGIN}${WAKE_PATH}`);
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(init.headers).toBeUndefined();
    expect(init.credentials).toBe('omit');
    expect(init.redirect).toBe('error');
    expect(init.referrerPolicy).toBe('no-referrer');
  });

  it('sends GET ready with the same options and no body or headers', async () => {
    const fetch = vi.fn(async () => json(200, { ready: true }));
    const transport = transportWithFetch(fetch)!;
    await transport.ready(new AbortController().signal);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${APPROVED_BETA_API_ORIGIN}${READY_PATH}`);
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers).toBeUndefined();
    expect(init.credentials).toBe('omit');
    expect(init.redirect).toBe('error');
  });

  it('never serializes tokens, passwords, nonces or disconnect keys into wake or ready requests', async () => {
    const fetch = vi.fn(async () => json(200, { ready: false }));
    const transport = transportWithFetch(fetch)!;
    await transport.ready(new AbortController().signal);
    await transport.wake(new AbortController().signal);
    const serialized = JSON.stringify(fetch.mock.calls);
    for (const secret of SECRETS) expect(serialized).not.toContain(secret);
  });
});

describe('wake transport: 응답 분류', () => {
  const signal = () => new AbortController().signal;

  it('classifies wake: 2xx accepted, 429 rate_limited, others error', async () => {
    for (const [status, kind] of [
      [202, 'accepted'],
      [200, 'accepted'],
      [429, 'rate_limited'],
      [500, 'error'],
      [503, 'error'],
      [404, 'error'],
    ] as const) {
      const transport = transportWithFetch(vi.fn(async () => new Response('', { status })))!;
      expect((await transport.wake(signal())).kind).toBe(kind);
    }
  });

  it('treats only 200 with body ready === true as ready (fail closed on everything else)', async () => {
    const cases: Array<[() => Response, string]> = [
      [() => json(200, { ready: true }), 'ready'],
      [() => json(200, { ready: 'true' }), 'not_ready'],
      [() => json(200, { ready: 1 }), 'not_ready'],
      [() => json(200, {}), 'not_ready'],
      [() => json(200, null), 'not_ready'],
      [() => new Response('not json', { status: 200 }), 'not_ready'],
      [() => json(202, { ready: true }), 'not_ready'],
      [() => json(429, {}), 'rate_limited'],
      [() => json(503, {}), 'error'],
      [() => json(500, {}), 'error'],
      [() => json(401, {}), 'error'],
    ];
    for (const [make, expected] of cases) {
      const transport = transportWithFetch(vi.fn(async () => make()))!;
      expect((await transport.ready(signal())).kind).toBe(expected);
    }
  });

  it('maps network rejection to error for both calls', async () => {
    const transport = transportWithFetch(
      vi.fn(async () => {
        throw new TypeError('network');
      }),
    )!;
    expect(await transport.wake(signal())).toEqual({ kind: 'error' });
    expect(await transport.ready(signal())).toEqual({ kind: 'error' });
  });

  it('times out a silent server as error and aborts the request', async () => {
    vi.useFakeTimers();
    let captured: AbortSignal | undefined;
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>(() => {
          captured = init.signal ?? undefined;
        }),
    );
    const transport = transportWithFetch(fetch as never, 100)!;
    const pending = transport.ready(signal());
    await vi.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toEqual({ kind: 'error' });
    expect(captured?.aborted).toBe(true);
  });

  it('stops a pending call when the caller aborts (unmount or cancel)', async () => {
    const controller = new AbortController();
    const fetch = vi.fn(() => new Promise<Response>(() => undefined));
    const transport = transportWithFetch(fetch as never)!;
    const pending = transport.wake(controller.signal);
    controller.abort();
    await expect(pending).resolves.toEqual({ kind: 'error' });
  });
});

// 가짜 시계와 가짜 대기. 대기 호출마다 시계를 그 만큼 밀어 준다.
function fakeClock() {
  let now = 0;
  const sleeps: number[] = [];
  return {
    now: () => now,
    sleep: async (ms: number, signal: AbortSignal) => {
      if (signal.aborted) return false;
      sleeps.push(ms);
      now += ms;
      return true;
    },
    sleeps,
  };
}

function scriptedTransport(script: {
  ready: Array<() => { kind: string }>;
  wake?: () => { kind: string };
}) {
  const calls = { ready: 0, wake: 0 };
  const transport: WakeTransport = {
    ready: async () => {
      const next = script.ready[Math.min(calls.ready, script.ready.length - 1)];
      calls.ready += 1;
      return next() as never;
    },
    wake: async () => {
      calls.wake += 1;
      return (script.wake ?? (() => ({ kind: 'accepted' })))() as never;
    },
  };
  return { transport, calls };
}

const ready = () => ({ kind: 'ready' });
const notReady = () => ({ kind: 'not_ready' });
const rateLimited = () => ({ kind: 'rate_limited' });
const failed = () => ({ kind: 'error' });

describe('awaitServerReady: 순서와 wake 횟수', () => {
  it('returns ready without waking when the first check is ready', async () => {
    const { transport, calls } = scriptedTransport({ ready: [ready] });
    const outcome = await awaitServerReady(
      { transport, ...fakeClock() },
      new AbortController().signal,
    );
    expect(outcome).toEqual({ kind: 'ready', waited: false });
    expect(calls).toEqual({ ready: 1, wake: 0 });
  });

  it('wakes exactly once after not-ready, then only polls ready', async () => {
    const { transport, calls } = scriptedTransport({
      ready: [notReady, notReady, notReady, ready],
    });
    const outcome = await awaitServerReady(
      { transport, ...fakeClock() },
      new AbortController().signal,
    );
    expect(outcome).toEqual({ kind: 'ready', waited: true });
    expect(calls.wake).toBe(1);
    expect(calls.ready).toBe(4);
  });

  it('treats a first-check error like not-ready and still wakes once', async () => {
    const { transport, calls } = scriptedTransport({ ready: [failed, ready] });
    const outcome = await awaitServerReady(
      { transport, ...fakeClock() },
      new AbortController().signal,
    );
    expect(outcome).toEqual({ kind: 'ready', waited: true });
    expect(calls.wake).toBe(1);
  });

  it('stops at a 429 on the first check without waking', async () => {
    const { transport, calls } = scriptedTransport({ ready: [rateLimited] });
    expect(
      await awaitServerReady({ transport, ...fakeClock() }, new AbortController().signal),
    ).toEqual({ kind: 'rate_limited' });
    expect(calls.wake).toBe(0);
  });

  it('retries (no polling) when wake fails with 5xx or network error', async () => {
    const { transport, calls } = scriptedTransport({
      ready: [notReady],
      wake: failed,
    });
    expect(
      await awaitServerReady({ transport, ...fakeClock() }, new AbortController().signal),
    ).toEqual({ kind: 'retry' });
    expect(calls.ready).toBe(1);
  });

  it('stops on 429 during wake and during polling', async () => {
    const wake429 = scriptedTransport({ ready: [notReady], wake: rateLimited });
    expect(
      await awaitServerReady(
        { transport: wake429.transport, ...fakeClock() },
        new AbortController().signal,
      ),
    ).toEqual({ kind: 'rate_limited' });

    const poll429 = scriptedTransport({ ready: [notReady, rateLimited] });
    expect(
      await awaitServerReady(
        { transport: poll429.transport, ...fakeClock() },
        new AbortController().signal,
      ),
    ).toEqual({ kind: 'rate_limited' });
  });

  it('keeps polling through 5xx/network errors and succeeds when ready arrives, waking only once', async () => {
    const clock = fakeClock();
    const { transport, calls } = scriptedTransport({
      ready: [notReady, failed, failed, ready],
    });
    const outcome = await awaitServerReady(
      { transport, now: clock.now, sleep: clock.sleep },
      new AbortController().signal,
    );
    expect(outcome).toEqual({ kind: 'ready', waited: true });
    expect(calls.wake).toBe(1);
    // 초기 확인 1회 + 조회 3회(5xx, 5xx, ready). 간격은 그대로 3초다.
    expect(calls.ready).toBe(4);
    expect(clock.sleeps.slice(0, 3)).toEqual([
      WAKE_FAST_POLL_MS,
      WAKE_FAST_POLL_MS,
      WAKE_FAST_POLL_MS,
    ]);
  });

  it('gives retry only after the full 9 minutes when every poll is a 5xx or network error', async () => {
    const clock = fakeClock();
    const { transport, calls } = scriptedTransport({ ready: [notReady, failed] });
    const outcome = await awaitServerReady(
      { transport, now: clock.now, sleep: clock.sleep },
      new AbortController().signal,
    );
    expect(outcome).toEqual({ kind: 'timeout' });
    expect(calls.wake).toBe(1);
    expect(clock.sleeps.reduce((a, b) => a + b, 0)).toBe(WAKE_WAIT_MAX_MS);
    expect(calls.ready).toBe(1 + 112);
  });
});

describe('wake·ready 응답 계약 (Infra 확정)', () => {
  const signal = () => new AbortController().signal;

  it('treats wake 503 as a start failure, which ends the wait with retry (다시 시도 상태)', async () => {
    const transport = transportWithFetch(vi.fn(async () => new Response('', { status: 503 })))!;
    expect(await transport.wake(signal())).toEqual({ kind: 'error' });
    const { transport: scripted, calls } = scriptedTransport({
      ready: [notReady],
      wake: failed,
    });
    expect(await awaitServerReady({ transport: scripted, ...fakeClock() }, signal())).toEqual({
      kind: 'retry',
    });
    expect(calls.wake).toBe(1);
  });

  it('judges only ready: ready=true is ready even with starting stages', async () => {
    const transport = transportWithFetch(
      vi.fn(async () => json(200, { ready: true, gateway: 'starting', core: 'starting' })),
    )!;
    expect(await transport.ready(signal())).toEqual({ kind: 'ready' });
  });

  it('reads gateway and core for display, and maps unknown values to null without failing', async () => {
    const transport = transportWithFetch(
      vi.fn(async () => json(200, { ready: false, gateway: 'booting-v9', core: 'starting' })),
    )!;
    expect(await transport.ready(signal())).toEqual({
      kind: 'not_ready',
      gateway: null,
      core: 'starting',
    });
  });
});

describe('awaitServerReady: 간격과 9분 상한 (가짜 시계)', () => {
  it('polls every 3s for the first 30s, every 5s after, and gives up at 9 minutes', async () => {
    const clock = fakeClock();
    const { transport, calls } = scriptedTransport({ ready: [notReady] });
    const outcome = await awaitServerReady(
      { transport, now: clock.now, sleep: clock.sleep },
      new AbortController().signal,
    );

    expect(outcome).toEqual({ kind: 'timeout' });
    expect(calls.wake).toBe(1);
    // 처음 30초: 3초 간격 10번, 그 뒤: 5초 간격 102번, 합 540초(9분)에서 끝난다.
    const fast = Array(10).fill(WAKE_FAST_POLL_MS);
    const slow = Array(102).fill(WAKE_SLOW_POLL_MS);
    expect(clock.sleeps).toEqual([...fast, ...slow]);
    expect(clock.sleeps.reduce((a, b) => a + b, 0)).toBe(WAKE_WAIT_MAX_MS);
    // 초기 확인 1회 + 조회 112회. wake를 다시 부르지 않는다.
    expect(calls.ready).toBe(1 + 112);
  });

  it('accepts readiness that arrives in the last poll before the cap', async () => {
    const clock = fakeClock();
    const script = Array(112).fill(notReady);
    script.push(ready);
    const { transport, calls } = scriptedTransport({ ready: script.map((f) => f) });
    const outcome = await awaitServerReady(
      { transport, now: clock.now, sleep: clock.sleep },
      new AbortController().signal,
    );
    expect(outcome).toEqual({ kind: 'ready', waited: true });
    expect(calls.wake).toBe(1);
  });

  it('stops polling right away when the caller aborts during the wait', async () => {
    const controller = new AbortController();
    const { transport, calls } = scriptedTransport({ ready: [notReady] });
    const outcome = await awaitServerReady(
      {
        transport,
        now: () => 0,
        sleep: async (_ms, signal) => {
          controller.abort();
          return !signal.aborted;
        },
      },
      controller.signal,
    );
    expect(outcome).toEqual({ kind: 'cancelled' });
    expect(calls.ready).toBe(1);
    expect(calls.wake).toBe(1);
  });
});

describe('defaultSleep', () => {
  it('resolves false as soon as the signal aborts', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const pending = defaultSleep(5_000, controller.signal);
    controller.abort();
    await expect(pending).resolves.toBe(false);
  });

  it('resolves true after the delay', async () => {
    vi.useFakeTimers();
    const pending = defaultSleep(3_000, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(pending).resolves.toBe(true);
  });
});

beforeEach(() => {
  vi.useRealTimers();
});
