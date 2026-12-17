import { describe, expect, it, vi } from 'vitest';

import { createConsentApi, needsReentry, type ConsentFailure } from '@/lib/beta-api/consent';

// 모든 값은 합성 데이터다.
const CONFIRM = 'https://synthetic.example.test/api/v1/auth/dev-ai/consent/confirm';
const TOKEN = 'https://synthetic.example.test/api/v1/auth/dev-ai/consent/token';
const INPUT = {
  clientId: 'c1',
  interactionUid: 'u1',
  bindingHash: 'h1',
  consentToken: 'synthetic-consent-token',
};

function res(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

function make(fetchImpl: typeof fetch, bearer: string | null = 'synthetic-bearer') {
  return createConsentApi({
    targets: { confirmUrl: CONFIRM, tokenUrl: TOKEN },
    getBearer: () => bearer,
    fetchImpl,
  });
}

describe('consent api with null targets', () => {
  it('never calls fetch', async () => {
    const f = vi.fn<typeof fetch>();
    const api = createConsentApi({
      targets: { confirmUrl: null, tokenUrl: null },
      getBearer: () => 'b',
      fetchImpl: f,
    });
    expect(api.isConfirmAvailable()).toBe(false);
    expect(await api.confirm(INPUT)).toEqual({ kind: 'unavailable' });
    expect(await api.issueToken(INPUT)).toEqual({ kind: 'unavailable' });
    expect(f).not.toHaveBeenCalled();
  });

  it('rejects non-https targets', async () => {
    const f = vi.fn<typeof fetch>();
    const api = createConsentApi({
      targets: { confirmUrl: 'http://synthetic.example.test/x', tokenUrl: null },
      getBearer: () => 'b',
      fetchImpl: f,
    });
    expect(await api.confirm(INPUT)).toEqual({ kind: 'unavailable' });
    expect(f).not.toHaveBeenCalled();
  });
});

describe('consent confirm', () => {
  it('sends the contract body with Bearer and no cookies', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(res(200, {}));
    expect(await make(f).confirm(INPUT)).toEqual({ kind: 'submitted' });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(CONFIRM);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('omit');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer synthetic-bearer');
    expect(JSON.parse(init?.body as string)).toEqual(INPUT);
  });

  it('does not call fetch without a Bearer', async () => {
    const f = vi.fn<typeof fetch>();
    expect(await make(f, null).confirm(INPUT)).toEqual({
      kind: 'error',
      reason: 'unauthenticated',
    });
    expect(f).not.toHaveBeenCalled();
  });

  const cases: Array<[number, unknown, ConsentFailure]> = [
    [400, { code: 'INVALID_REQUEST' }, 'invalid_request'],
    [401, { code: 'UNAUTHENTICATED' }, 'unauthenticated'],
    [403, { code: 'DEV_AI_NOT_GRANTED' }, 'not_granted'],
    [403, { error: { code: 'CSRF_INVALID' } }, 'csrf_invalid'],
    [409, { error: 'APPROVAL_PENDING' }, 'approval_pending'],
    [410, { code: 'EXPIRED' }, 'csrf_invalid'],
    [503, undefined, 'server_busy'],
    [500, { code: 'GENERAL_FAILURE' }, 'failed'],
  ];
  it.each(cases)('maps %s %j to %s without a second request', async (status, body, reason) => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(res(status, body));
    expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('treats a lost response as lost with no resend', async () => {
    const f = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('net'));
    expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason: 'lost' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('flags re-entry reasons', () => {
    expect(needsReentry('csrf_invalid')).toBe(true);
    expect(needsReentry('lost')).toBe(true);
    expect(needsReentry('failed')).toBe(true);
    expect(needsReentry('unauthenticated')).toBe(true);
    expect(needsReentry('approval_pending')).toBe(false);
    expect(needsReentry('not_granted')).toBe(false);
  });
});

describe('consent token issue', () => {
  it('returns the token from a 200 response', async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValue(res(200, { consentToken: 'synthetic-consent-token', expiresIn: 300 }));
    expect(await make(f).issueToken(INPUT)).toEqual({
      kind: 'issued',
      consentToken: 'synthetic-consent-token',
      expiresIn: 300,
    });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(TOKEN);
    expect(JSON.parse(init?.body as string)).toEqual({ clientId: 'c1', interactionUid: 'u1' });
  });

  it('does not invent a token from a malformed 200', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(res(200, {}));
    expect(await make(f).issueToken(INPUT)).toEqual({ kind: 'error', reason: 'failed' });
  });
});

describe('consent error classification (R1 M-01)', () => {
  // HTTP 상태가 본문 코드보다 우선한다. 본문이 다른 코드를 말해도 401·410·500·503은 상태 기준으로 처리한다.
  const conflicts: Array<[number, unknown, ConsentFailure]> = [
    [401, { error: 'APPROVAL_PENDING' }, 'unauthenticated'],
    [401, { error: 'DEV_AI_NOT_GRANTED' }, 'unauthenticated'],
    [410, { error: 'INVALID_REQUEST' }, 'csrf_invalid'],
    [410, { error: 'DEV_AI_NOT_GRANTED' }, 'csrf_invalid'],
    [500, { error: 'APPROVAL_PENDING' }, 'failed'],
    [500, { error: 'DEV_AI_NOT_GRANTED' }, 'failed'],
    [503, { error: 'INVALID_REQUEST' }, 'server_busy'],
  ];
  it.each(conflicts)('HTTP %s wins over body %j', async (status, body, reason) => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(res(status, body));
    expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason });
    expect(f).toHaveBeenCalledTimes(1);
  });

  // 상속 속성 이름이 코드로 오면 CODE_MAP 조회에 걸리면 안 된다.
  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf'])(
    'treats inherited property name %s as an unknown code',
    async (code) => {
      for (const body of [{ error: code }, { code }, { error: { code } }]) {
        const f = vi.fn<typeof fetch>().mockResolvedValue(res(403, body));
        expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason: 'failed' });
      }
    },
  );

  it('does not let a __proto__ key in the body change the result', async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{"__proto__":{"error":"CSRF_INVALID"}}', { status: 403 }));
    expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason: 'failed' });
  });
});
