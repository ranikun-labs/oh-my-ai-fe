import { createBetaApiClient } from '@/lib/beta-api/client';

const ORIGIN = 'https://api.example.test';
const TOKEN = 'tok-test-value';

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
    expect(
      await client.submitApply({ email: 'a@b.c', name: 'n', introduction: '', consent: true }),
    ).toEqual({ kind: 'unavailable' });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'unavailable' });
    expect(await client.getSignupState()).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('makes zero fetch calls when the origin is null', async () => {
    const fetchImpl = vi.fn();
    const client = createBetaApiClient({ betaApiOrigin: null, enabled: true, fetchImpl });
    await client.submitApply({ email: 'a@b.c', name: 'n', introduction: '', consent: true });
    await client.acceptInvite(TOKEN);
    await client.getSignupState();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('makes zero fetch calls when the origin is not https', async () => {
    const fetchImpl = vi.fn();
    const client = createBetaApiClient({
      betaApiOrigin: 'http://api.example.test',
      enabled: true,
      fetchImpl,
    });
    await client.acceptInvite(TOKEN);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not send the apply request without consent', async () => {
    const fetchImpl = vi.fn();
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(
      await client.submitApply({ email: 'a@b.c', name: 'n', introduction: '', consent: false }),
    ).toEqual({ kind: 'input_error' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('shows received only when the server answers 200 with status received', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { status: 'received' }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(
      await client.submitApply({ email: 'a@b.c', name: 'n', introduction: 'x', consent: true }),
    ).toEqual({ kind: 'received' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`${ORIGIN}/beta/apply`);
    expect(init.credentials).toBe('include');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(JSON.parse(init.body)).toEqual({ email: 'a@b.c', name: 'n', introduction: 'x' });
  });

  it('treats a 200 without the received status as retryable, not success', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(
      await client.submitApply({ email: 'a@b.c', name: 'n', introduction: '', consent: true }),
    ).toEqual({ kind: 'retryable' });
  });

  it('maps every apply 4xx to one input error and 5xx or network failure to retryable', async () => {
    const input = { email: 'a@b.c', name: 'n', introduction: '', consent: true };
    for (const status of [400, 403, 405, 413, 415]) {
      const client = createBetaApiClient({
        betaApiOrigin: ORIGIN,
        enabled: true,
        fetchImpl: vi.fn().mockResolvedValue(jsonResponse(status)),
      });
      expect(await client.submitApply(input)).toEqual({ kind: 'input_error' });
    }
    const fiveXx = createBetaApiClient({
      betaApiOrigin: ORIGIN,
      enabled: true,
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse(500)),
    });
    expect(await fiveXx.submitApply(input)).toEqual({ kind: 'retryable' });
    const network = createBetaApiClient({
      betaApiOrigin: ORIGIN,
      enabled: true,
      fetchImpl: vi.fn().mockRejectedValue(new TypeError('net')),
    });
    expect(await network.submitApply(input)).toEqual({ kind: 'retryable' });
  });

  it('sends the invite token only in the JSON body and never in the URL', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { status: 'accepted' }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'accepted' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).not.toContain(TOKEN);
    expect(JSON.parse(init.body)).toEqual({ token: TOKEN });
  });

  it('shows every invite failure as one invalid state with no separate already-used state', async () => {
    for (const status of [400, 401, 403, 404, 409, 410]) {
      const client = createBetaApiClient({
        betaApiOrigin: ORIGIN,
        enabled: true,
        fetchImpl: vi.fn().mockResolvedValue(jsonResponse(status)),
      });
      expect(await client.acceptInvite(TOKEN)).toEqual({ kind: 'invalid' });
    }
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

  it('passes each of the five signup states through unchanged and sends no token', async () => {
    for (const state of ['none', 'not_started', 'in_progress', 'completed', 'unknown']) {
      const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { state }));
      const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
      expect(await client.getSignupState()).toEqual({ kind: 'state', state });
      const [url, init] = fetchImpl.mock.calls[0];
      expect(url).toBe(`${ORIGIN}/beta/signup/state`);
      expect(init.body).toBeUndefined();
    }
  });

  it('treats an unrecognized signup state value as invalid, not as a merged state', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { state: 'maybe' }));
    const client = createBetaApiClient({ betaApiOrigin: ORIGIN, enabled: true, fetchImpl });
    expect(await client.getSignupState()).toEqual({ kind: 'invalid' });
  });
});
