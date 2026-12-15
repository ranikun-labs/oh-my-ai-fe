import { createBetaApiClient } from '@/lib/beta-api/client';

// 수락 응답 분류와 전송 경계(client 단위, fetch 대역). 응답 본문 문구는 결과에 담지 않는다.
const APPROVED = 'https://api.devai.ranikunlabs.com';
const TOKEN = 'tok-accept-client';

describe('accept client: status classification and transport', () => {
  it.each([
    [400, { kind: 'failed', status: 400 }],
    [403, { kind: 'failed', status: 403 }],
    [404, { kind: 'failed', status: 404 }],
    [405, { kind: 'failed', status: 405 }],
    [413, { kind: 'failed', status: 413 }],
    [415, { kind: 'failed', status: 415 }],
    [500, { kind: 'retryable' }],
  ])('maps %i and returns no response body text', async (status, expected) => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ error: 'SECRET-BODY-ERROR' }), { status }),
    );
    const client = createBetaApiClient({ betaApiOrigin: APPROVED, enabled: true, fetchImpl });
    const result = await client.acceptInvite(TOKEN);
    expect(result).toEqual(expected);
    expect(JSON.stringify(result)).not.toContain('SECRET-BODY-ERROR');
  });

  it('sends exactly one request on a 500 (no automatic resend)', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 500 }));
    const client = createBetaApiClient({ betaApiOrigin: APPROVED, enabled: true, fetchImpl });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'retryable' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('sends zero requests when the flag is OFF, even with the approved origin', async () => {
    const fetchImpl = vi.fn();
    const client = createBetaApiClient({ betaApiOrigin: APPROVED, enabled: false, fetchImpl });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('keeps the approved transport: fixed path, JSON body {token}, redirect error, credentials include', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ status: 'accepted' }), { status: 200 }),
    );
    const client = createBetaApiClient({ betaApiOrigin: APPROVED, enabled: true, fetchImpl });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'accepted' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${APPROVED}/beta/invite/accept`);
    expect(url).not.toContain(TOKEN);
    expect(init.body).toBe(JSON.stringify({ token: TOKEN }));
    expect(init.redirect).toBe('error');
    expect(init.credentials).toBe('include');
  });
});
