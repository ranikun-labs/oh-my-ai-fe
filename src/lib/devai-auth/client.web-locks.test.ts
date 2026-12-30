// RPL-446 E-01: 여러 탭의 갱신 요청을 Web Locks로 줄 세우는 조건과, 락 API가 비정상일 때의 동작을 본다. 모든 값은 합성이다.
import { afterEach, describe, expect, it } from 'vitest';

import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { canSerializeRefresh, createDevAiAuthClient } from '@/lib/devai-auth/client';
import { installWebLocks, removeWebLocks } from '@/test/web-locks.testhelper';

afterEach(() => removeWebLocks());

// 응답을 테스트가 직접 내려보낸다.
function gatedFetch() {
  const started: string[] = [];
  const pending: Array<(res: Response) => void> = [];
  const fetchImpl = (async (url: string) => {
    started.push(String(url));
    return await new Promise<Response>((resolve) => pending.push(resolve));
  }) as unknown as typeof fetch;
  return {
    fetchImpl,
    started,
    release: (status: number) => pending.shift()?.(new Response('{}', { status })),
  };
}
const tick = () => new Promise((done) => setTimeout(done, 0));
const client = (fetchImpl: typeof fetch) =>
  createDevAiAuthClient({
    origin: APPROVED_BETA_API_ORIGIN,
    enabled: true,
    paths: DEVAI_AUTH_PATHS,
    fetchImpl,
    requestTimeoutMs: 60_000,
  });

describe('canSerializeRefresh', () => {
  it('Web Locks가 없으면 거짓이다', () => {
    removeWebLocks();
    expect(canSerializeRefresh()).toBe(false);
  });

  it('locks가 있어도 request가 함수가 아니면 거짓이다', () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {} });
    expect(canSerializeRefresh()).toBe(false);
    removeWebLocks();
  });

  it('request 함수가 있으면 참이다', () => {
    installWebLocks();
    expect(canSerializeRefresh()).toBe(true);
  });
});

describe('Web Locks가 있을 때 탭 사이 갱신 직렬화', () => {
  it('두 클라이언트가 동시에 갱신하면 두 번째 요청은 첫 응답이 끝난 뒤에 나간다', async () => {
    installWebLocks();
    const gate = gatedFetch();
    const first = client(gate.fetchImpl);
    const second = client(gate.fetchImpl);
    const a = first.restoreSession();
    const b = second.restoreSession();
    await tick();
    expect(gate.started).toHaveLength(1);
    gate.release(400);
    await tick();
    expect(gate.started).toHaveLength(2);
    gate.release(400);
    await Promise.all([a, b]);
  });
});

describe('락 API가 던지는 경우', () => {
  it('request가 동기적으로 던지면 갱신 요청을 보내지 않고 복원을 실패로 끝낸다', async () => {
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request() {
          throw new Error('synthetic');
        },
      },
    });
    const gate = gatedFetch();
    const restored = await client(gate.fetchImpl).restoreSession();
    expect(restored).toBe(false);
    expect(gate.started).toHaveLength(0);
  });
});
