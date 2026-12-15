import { describe, expect, it, vi } from 'vitest';

import {
  createHandoffTransport,
  resumeDisconnect,
  type DisconnectConfig,
  type FlowDeps,
  type KeyValueStore,
} from '@/lib/beta-api/disconnect-handoff';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

const BINDING = 'a'.repeat(64);
const NONCE_BODY = { nonce: 'NONCE-VALUE-0123456789', expiresAt: 2_000 };

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

function transport(fetch: ReturnType<typeof vi.fn>, retryTransient: boolean) {
  return createHandoffTransport({
    fetch: fetch as unknown as (url: string, init: RequestInit) => Promise<Response>,
    accessToken: 'ACCESS-TOKEN-XYZ',
    approvedHandoffOrigin: APPROVED_BETA_API_ORIGIN,
    retryTransient,
    timeoutMs: 1_000,
  });
}

const HANDOFF_INPUT = {
  clientId: 'client-dev-ai',
  disconnectKey: 'key-disconnect-1',
  bindingHash: BINDING,
  interactionUid: 'uid-1',
};

describe('② handoff: 준비 확인 뒤 첫 호출의 1회 재시도', () => {
  it('retries once on 503 after a ready gate, then succeeds', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(json(200, NONCE_BODY));
    const result = await transport(fetch, true)(HANDOFF_INPUT);
    expect(result).toEqual({ kind: 'ok', nonce: NONCE_BODY.nonce, expiresAt: 2_000 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('retries once on a network error after a ready gate, then succeeds', async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(json(200, NONCE_BODY));
    expect((await transport(fetch, true)(HANDOFF_INPUT)).kind).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('stops after one retry: two 5xx responses are classified, with no third send', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 500 }));
    const result = await transport(fetch, true)(HANDOFF_INPUT);
    expect(result).toEqual({ kind: 'error', code: 'unknown' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not retry without the ready gate', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 503 }));
    const result = await transport(fetch, false)(HANDOFF_INPUT);
    expect(result).toEqual({ kind: 'error', code: 'unavailable' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('never retries a 4xx answer, even after a ready gate', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 401 }));
    const result = await transport(fetch, true)(HANDOFF_INPUT);
    expect(result).toEqual({ kind: 'error', code: 'unauthorized' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('④ consume: 재시도 없음 (일회성 nonce 소비)', () => {
  it('navigates to consume exactly once and sends no extra request for it', async () => {
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      json(200, NONCE_BODY),
    );
    const assign = vi.fn<(url: string) => void>();
    const memory = new Map<string, string>();
    const store: KeyValueStore = {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
    };
    store.setItem(
      'omai.disconnect.session',
      JSON.stringify({ disconnectKey: 'key-disconnect-1', startedAt: 1_000 }),
    );
    const deps: FlowDeps = {
      store,
      assign,
      replaceUrl: () => undefined,
      now: () => 1_000,
    };
    const config: DisconnectConfig = {
      enabled: true,
      clientId: 'client-dev-ai',
      oauthHost: 'https://oauth.example.test',
      startPath: '/disconnect/start',
      consumePath: '/disconnect/consume',
      handoffOrigin: APPROVED_BETA_API_ORIGIN,
    };

    const result = await resumeDisconnect(deps, config, 'client-dev-ai', transport(fetch, true), {
      pathname: '/oauth/disconnect',
      search: '',
      hash: `#interactionUid=uid-1&bindingHash=${BINDING}`,
    });

    expect(result).toEqual({ kind: 'consume_navigating' });
    // 요청은 ② 한 번뿐이다. ④는 최상위 이동 한 번이고 fetch로 보내지 않는다.
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe(
      `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/disconnect/handoff`,
    );
    expect(assign).toHaveBeenCalledTimes(1);
    expect(String(assign.mock.calls[0]?.[0])).toMatch(
      /^https:\/\/oauth\.example\.test\/disconnect\/consume#nonce=/,
    );
  });
});
