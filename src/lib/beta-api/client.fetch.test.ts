import { createBetaApiClient } from '@/lib/beta-api/client';

// 실제 createBetaApiClient에 fetch 대역을 넣어 요청 경로·본문·응답 분류를 직접 확인한다(m-05, M-02).
const APPROVED = 'https://api.devai.ranikunlabs.com';
const TOKEN = 'tok-fetch-check';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

function makeClient(opts: { origin: string | null; enabled: boolean; fetchImpl: typeof fetch }) {
  return createBetaApiClient({
    betaApiOrigin: opts.origin,
    enabled: opts.enabled,
    fetchImpl: opts.fetchImpl,
  });
}

describe('beta api client with fetch mock (m-05)', () => {
  it('sends zero fetch calls when the flag is OFF even with the approved origin', async () => {
    const fetchImpl = vi.fn();
    const client = makeClient({ origin: APPROVED, enabled: false, fetchImpl });
    expect(await client.confirmInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends zero fetch calls when the flag is ON but the origin is null', async () => {
    const fetchImpl = vi.fn();
    const client = makeClient({ origin: null, enabled: true, fetchImpl });
    expect(await client.confirmInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    expect(client.isAvailable()).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends zero fetch calls for a well-formed https origin that is not the approved one (M-02)', async () => {
    const fetchImpl = vi.fn();
    for (const origin of [
      'https://api.other.example',
      'https://api.devai.ranikunlabs.com/',
      'https://API.devai.ranikunlabs.com',
      'https://api.devai.ranikunlabs.com:8443',
      'https://devai.ranikunlabs.com',
    ]) {
      const client = makeClient({ origin, enabled: true, fetchImpl });
      expect(await client.confirmInvite(TOKEN)).toEqual({ kind: 'unavailable' });
      expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('posts the confirm check to the fixed path with the exact JSON body and no token in the URL', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { valid: true }));
    const client = makeClient({ origin: APPROVED, enabled: true, fetchImpl });
    await client.confirmInvite(TOKEN);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${APPROVED}/beta/invite`);
    expect(url).not.toContain(TOKEN);
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ token: TOKEN }));
    expect(init.redirect).toBe('error');
    expect(init.credentials).toBe('include');
  });

  it.each([
    ['200 valid true', jsonResponse(200, { valid: true }), { kind: 'valid' }],
    ['200 valid false', jsonResponse(200, { valid: false }), { kind: 'invalid' }],
    ['200 without a valid field', jsonResponse(200, { ok: 1 }), { kind: 'retryable' }],
    ['200 with a non-JSON body', new Response('<html>', { status: 200 }), { kind: 'retryable' }],
    ['3xx', new Response(null, { status: 302 }), { kind: 'retryable' }],
    ['4xx', jsonResponse(400, { error: 'x' }), { kind: 'invalid' }],
    ['5xx', jsonResponse(503, {}), { kind: 'retryable' }],
  ])('classifies %s', async (_label, response, expected) => {
    const client = makeClient({
      origin: APPROVED,
      enabled: true,
      fetchImpl: vi.fn(async () => response),
    });
    expect(await client.confirmInvite(TOKEN)).toEqual(expected);
  });

  it('classifies a network failure as retryable', async () => {
    const client = makeClient({
      origin: APPROVED,
      enabled: true,
      fetchImpl: vi.fn(async () => {
        throw new TypeError('network down');
      }),
    });
    expect(await client.confirmInvite(TOKEN)).toEqual({ kind: 'retryable' });
  });
});
