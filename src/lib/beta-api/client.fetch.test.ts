import { createBetaApiClient } from '@/lib/beta-api/client';
import { resolveBetaOrigins } from '@/constants/beta-api';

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

describe('M-02 policy applies to every request path, flag ON (not the flag as justification)', () => {
  const APPLY = {
    email: 'a@example.test',
    name: '홍',
    introduction: '',
    consent: true,
    ageConfirmed: true,
  };

  it.each([
    'https://api.other.example',
    'https://api.devai.ranikunlabs.com.evil.example',
    'https://api.devai.ranikunlabs.com:443/',
    'https://api.devai.ranikunlabs.com/',
  ])('sends zero requests on apply, confirm and accept for %s with the flag ON', async (origin) => {
    const fetchImpl = vi.fn();
    const client = makeClient({ origin, enabled: true, fetchImpl });
    expect(await client.submitApply(APPLY)).toEqual({ kind: 'unavailable' });
    expect(await client.confirmInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ['trailing slash', 'https://api.devai.ranikunlabs.com/'],
    ['uppercase host', 'https://API.devai.ranikunlabs.com'],
    ['other port', 'https://api.devai.ranikunlabs.com:8443'],
    ['other host', 'https://api.other.example'],
  ])('build input %s never becomes an origin', (_label, value) => {
    const resolved = resolveBetaOrigins({ VITE_BETA_API_ORIGIN: value }, true);
    expect(resolved.betaApiOrigin).toBeNull();
  });

  it('sends ageConfirmed true in the apply body, and sends nothing when it is unchecked', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { status: 'received' }));
    const client = makeClient({ origin: APPROVED, enabled: true, fetchImpl });
    expect(await client.submitApply(APPLY)).toEqual({ kind: 'received' });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ ageConfirmed: true });
    expect(await client.submitApply({ ...APPLY, ageConfirmed: false })).toEqual({
      kind: 'input_error',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('posts apply to the fixed path with the approved origin only', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { status: 'received' }));
    const client = makeClient({ origin: APPROVED, enabled: true, fetchImpl });
    expect(await client.submitApply(APPLY)).toEqual({ kind: 'received' });
    const [url] = fetchImpl.mock.calls[0] as unknown as [string];
    expect(url).toBe(`${APPROVED}/beta/apply`);
  });
});

describe('redirect policy: no request follows a redirect (sensitive data stays on the approved server)', () => {
  it('sets redirect to error on apply, confirm and accept', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { valid: true, status: 'received' }));
    const client = makeClient({ origin: APPROVED, enabled: true, fetchImpl });
    await client.submitApply({
      email: 'a@example.test',
      name: '홍',
      introduction: '',
      consent: true,
      ageConfirmed: true,
    });
    await client.confirmInvite(TOKEN);
    await client.acceptInvite(TOKEN);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    for (const call of fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>) {
      expect(call[1].redirect).toBe('error');
    }
  });

  it.each(['apply', 'confirm', 'accept'] as const)(
    'does not follow a 3xx on %s: the redirect target is never requested',
    async (op) => {
      const fetchImpl = vi.fn(
        async () =>
          new Response(null, { status: 302, headers: { Location: 'https://evil.example/steal' } }),
      );
      const client = makeClient({ origin: APPROVED, enabled: true, fetchImpl });
      if (op === 'apply')
        await client.submitApply({
          email: 'a@example.test',
          name: '홍',
          introduction: '',
          consent: true,
          ageConfirmed: true,
        });
      if (op === 'confirm') await client.confirmInvite(TOKEN);
      if (op === 'accept') await client.acceptInvite(TOKEN);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const urls = (fetchImpl.mock.calls as unknown as Array<[string]>).map((c) => c[0]);
      expect(urls.every((u) => u.startsWith(APPROVED + '/'))).toBe(true);
    },
  );
});
