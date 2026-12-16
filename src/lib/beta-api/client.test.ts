import { createBetaApiClient } from '@/lib/beta-api/client';

const ORIGIN = 'https://api.devai.ranikunlabs.com'; // 승인 Origin(M-02)
const TOKEN = 'tok-test-value';
const INPUT = { email: 'a@b.c', name: 'n', introduction: '', consent: true, ageConfirmed: true };

function jsonResponse(status: number, body: unknown = null): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('beta api client (mocked fetch)', () => {
  it('makes zero fetch calls when the flag is OFF even with an origin', async () => {
    const fetchImpl = vi.fn();
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: false, fetchImpl });
    expect(await client.submitApply(INPUT)).toEqual({ kind: 'unavailable' });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('makes zero fetch calls when the origin is null', async () => {
    const fetchImpl = vi.fn();
    const client = createBetaApiClient({ betaApiOrigin: null, enabled: true, fetchImpl });
    await client.submitApply(INPUT);
    await client.acceptInvite(TOKEN);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('makes zero fetch calls for origins that fail the format check', async () => {
    const bad = [
      'http://api.example.test',
      'https://user:pw@api.example.test',
      'https://api.example.test/beta',
      'https://api.example.test/',
      'https://api.example.test?x=1',
      'https://api.example.test#f',
      'not a url',
    ];
    for (const betaApiOrigin of bad) {
      const fetchImpl = vi.fn();
      const client = createBetaApiClient({ betaApiOrigin, enabled: true, fetchImpl });
      await client.acceptInvite(TOKEN);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it('does not send the apply request without consent', async () => {
    const fetchImpl = vi.fn();
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(await client.submitApply({ ...INPUT, consent: false })).toEqual({ kind: 'input_error' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('shows received only when the server answers 200 with status received', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { status: 'received' }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(await client.submitApply({ ...INPUT, introduction: 'x' })).toEqual({ kind: 'received' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`${ORIGIN}/beta/apply`);
    expect(init.credentials).toBe('include');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(JSON.parse(init.body)).toEqual({
      email: 'a@b.c',
      name: 'n',
      introduction: 'x',
      ageConfirmed: true,
    });
  });

  it('treats a 200 without the received status as retryable, not success', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(await client.submitApply(INPUT)).toEqual({ kind: 'retryable' });
  });

  it('maps apply 4xx to one input error and 5xx or network failure to retryable', async () => {
    for (const status of [400, 403, 405, 413, 415]) {
      const client = createBetaApiClient({
        betaApiOrigin: ORIGIN,
        enabled: true,
        fetchImpl: vi.fn().mockResolvedValue(jsonResponse(status)),
      });
      expect(await client.submitApply(INPUT)).toEqual({ kind: 'input_error' });
    }
    const fiveXx = createBetaApiClient({
      betaApiOrigin: ORIGIN,
      enabled: true,
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse(500)),
    });
    expect(await fiveXx.submitApply(INPUT)).toEqual({ kind: 'retryable' });
    const network = createBetaApiClient({
      betaApiOrigin: ORIGIN,
      enabled: true,
      fetchImpl: vi.fn().mockRejectedValue(new TypeError('net')),
    });
    expect(await network.submitApply(INPUT)).toEqual({ kind: 'retryable' });
  });

  it('sends the invite token only in the JSON body and never in the URL', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { status: 'accepted' }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'accepted' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`${ORIGIN}/beta/invite/accept`);
    expect(url).not.toContain(TOKEN);
    expect(JSON.parse(init.body)).toEqual({ token: TOKEN });
  });

  it('returns only the status code on failure, with no cookie or body data', async () => {
    const res = new Response(JSON.stringify({ error: 'x' }), {
      status: 400,
      headers: { 'Set-Cookie': 'beta_signup_ticket=abc; HttpOnly' },
    });
    const client = createBetaApiClient({
      betaApiOrigin: ORIGIN,
      enabled: true,
      fetchImpl: vi.fn().mockResolvedValue(res),
    });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'failed', status: 400 });
  });

  it('returns retryable for invite 5xx and network failures', async () => {
    const fiveXx = createBetaApiClient({
      betaApiOrigin: ORIGIN,
      enabled: true,
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse(503)),
    });
    expect(await fiveXx.acceptInvite(TOKEN)).toEqual({ kind: 'retryable' });
    const network = createBetaApiClient({
      betaApiOrigin: ORIGIN,
      enabled: true,
      fetchImpl: vi.fn().mockRejectedValue(new TypeError('x')),
    });
    expect(await network.acceptInvite(TOKEN)).toEqual({ kind: 'retryable' });
  });

  it('never reports an already-used token as success', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(400, { error: 'x' }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect((await client.acceptInvite(TOKEN)).kind).not.toBe('accepted');
  });
});
