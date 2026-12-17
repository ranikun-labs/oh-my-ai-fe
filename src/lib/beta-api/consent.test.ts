import { describe, expect, it, vi } from 'vitest';

import { createConsentApi, needsReentry, type ConsentFailure } from '@/lib/beta-api/consent';

// 모든 값은 합성 데이터다.
const CONFIRM = 'https://synthetic.example.test/api/v1/auth/dev-ai/consent/confirm';
const TOKEN = 'https://synthetic.example.test/api/v1/auth/dev-ai/consent/token';
const NONCE = 'N'.repeat(43);
const OK_BODY = { nonce: NONCE, expiresAt: 1800000000 };
const INPUT = {
  clientId: 'c1',
  interactionUid: 'u1',
  bindingHash: 'h1',
  consentToken: 'synthetic-consent-token',
  issuedWith: 'synthetic-bearer',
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
    const f = vi.fn<typeof fetch>().mockResolvedValue(res(200, OK_BODY));
    expect(await make(f).confirm(INPUT)).toEqual({
      kind: 'confirmed',
      nonce: NONCE,
      expiresAt: 1800000000,
    });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(CONFIRM);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('omit');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer synthetic-bearer');
    const wire = {
      clientId: INPUT.clientId,
      interactionUid: INPUT.interactionUid,
      bindingHash: INPUT.bindingHash,
      consentToken: INPUT.consentToken,
    };
    expect(JSON.parse(init?.body as string)).toEqual(wire);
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
    [400, { error: 'INVALID_REQUEST' }, 'invalid_request'],
    [401, { error: 'UNAUTHENTICATED' }, 'unauthenticated'],
    [403, { error: 'DEV_AI_NOT_GRANTED' }, 'not_granted'],
    [403, { error: 'CSRF_INVALID' }, 'csrf_invalid'],
    [409, { error: 'APPROVAL_PENDING' }, 'approval_pending'],
    [410, { error: 'EXPIRED' }, 'csrf_invalid'],
    [503, undefined, 'server_busy'],
    [500, { error: 'GENERAL_FAILURE' }, 'failed'],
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
      issuedWith: 'synthetic-bearer',
    });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(TOKEN);
    expect(JSON.parse(init?.body as string)).toEqual({ clientId: 'c1', interactionUid: 'u1' });
  });

  it('does not invent a token from a malformed 200', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(res(200, OK_BODY));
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

describe('consent token and confirm share one auth context (R1 M-02, m-02)', () => {
  const ISSUED = res(200, { consentToken: 'synthetic-consent-token', expiresIn: 300 });
  const REF = { clientId: 'c1', interactionUid: 'u1' };

  function withBearers(f: typeof fetch, bearers: Array<string | null>) {
    let i = 0;
    return createConsentApi({
      targets: { confirmUrl: CONFIRM, tokenUrl: TOKEN },
      getBearer: () => bearers[Math.min(i++, bearers.length - 1)] ?? null,
      fetchImpl: f,
    });
  }
  // allow()는 발급 때 getBearer를 한 번, confirm 직전에 한 번 읽는다.
  const ok = () =>
    vi.fn<typeof fetch>((input) =>
      Promise.resolve(String(input) === TOKEN ? ISSUED.clone() : res(200, OK_BODY)),
    );

  it('confirms when the Bearer is unchanged', async () => {
    const f = ok();
    expect(await withBearers(f, ['b1', 'b1']).allow(REF, 'h1')).toEqual({
      kind: 'confirmed',
      nonce: NONCE,
      expiresAt: 1800000000,
    });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('does not confirm when the Bearer changed after issue', async () => {
    const f = ok();
    expect(await withBearers(f, ['b1', 'b2']).allow(REF, 'h1')).toEqual({
      kind: 'error',
      reason: 'unauthenticated',
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0]![0])).toBe(TOKEN);
  });

  it('does not confirm when the Bearer is gone after issue', async () => {
    const f = ok();
    expect((await withBearers(f, ['b1', null]).allow(REF, 'h1')).kind).toBe('error');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('confirm alone refuses a different issuing Bearer', async () => {
    const f = vi.fn<typeof fetch>();
    const api = withBearers(f, ['b2']);
    expect(await api.confirm({ ...INPUT, issuedWith: 'b1' })).toEqual({
      kind: 'error',
      reason: 'unauthenticated',
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('keeps the Bearer only in the Authorization header', async () => {
    const f = ok();
    await withBearers(f, ['secret-bearer-xyz', 'secret-bearer-xyz']).allow(REF, 'h1');
    for (const [url, init] of f.mock.calls) {
      expect(String(url)).not.toContain('secret-bearer-xyz');
      expect(String(init?.body)).not.toContain('secret-bearer-xyz');
    }
  });

  const badExpiry: Array<[string, string]> = [
    ['missing', '{"consentToken":"t"}'],
    ['zero', '{"consentToken":"t","expiresIn":0}'],
    ['negative', '{"consentToken":"t","expiresIn":-1}'],
    ['string', '{"consentToken":"t","expiresIn":"300"}'],
    ['null', '{"consentToken":"t","expiresIn":null}'],
    ['infinite', '{"consentToken":"t","expiresIn":1e999}'],
    ['empty token', '{"consentToken":"","expiresIn":300}'],
  ];
  it.each(badExpiry)('treats %s token response as a failure, not an issue', async (_n, raw) => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(raw, { status: 200 }));
    expect(await make(f).issueToken(REF)).toEqual({ kind: 'error', reason: 'failed' });
    const g = vi.fn<typeof fetch>().mockResolvedValue(new Response(raw, { status: 200 }));
    expect(await make(g).allow(REF, 'h1')).toEqual({ kind: 'error', reason: 'failed' });
    expect(g).toHaveBeenCalledTimes(1);
  });
});

describe('consent R2 follow-up: wire shape, nonce, partial null', () => {
  it('reads only {"error": code}; other shapes are an unknown failure', async () => {
    for (const body of [{ code: 'CSRF_INVALID' }, { error: { code: 'CSRF_INVALID' } }]) {
      const f = vi.fn<typeof fetch>().mockResolvedValue(res(403, body));
      expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason: 'failed' });
    }
  });

  it('maps 410 EXPIRED and 403 CSRF_INVALID to the same reason', async () => {
    const a = await make(
      vi.fn<typeof fetch>().mockResolvedValue(res(410, { error: 'EXPIRED' })),
    ).confirm(INPUT);
    const b = await make(
      vi.fn<typeof fetch>().mockResolvedValue(res(403, { error: 'CSRF_INVALID' })),
    ).confirm(INPUT);
    expect(a).toEqual(b);
  });

  const badOk: Array<[string, unknown]> = [
    ['empty body', {}],
    ['short nonce', { nonce: 'abc', expiresAt: 1800000000 }],
    ['nonce with symbols', { nonce: '+'.repeat(43), expiresAt: 1800000000 }],
    ['non-string nonce', { nonce: 1, expiresAt: 1800000000 }],
    ['missing expiresAt', { nonce: NONCE }],
    ['string expiresAt', { nonce: NONCE, expiresAt: '1800000000' }],
    ['negative expiresAt', { nonce: NONCE, expiresAt: -1 }],
    ['fractional expiresAt', { nonce: NONCE, expiresAt: 1.5 }],
  ];
  it.each(badOk)('treats a 200 with %s as a failure', async (_n, body) => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(res(200, body));
    expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason: 'failed' });
  });

  it.each([
    ['confirm only', { confirmUrl: CONFIRM, tokenUrl: null }],
    ['token only', { confirmUrl: null, tokenUrl: TOKEN }],
  ])('allow() sends zero requests when only %s is set', async (_n, targets) => {
    const f = vi.fn<typeof fetch>();
    const api = createConsentApi({ targets, getBearer: () => 'b', fetchImpl: f });
    expect(await api.allow({ clientId: 'c1', interactionUid: 'u1' }, 'h1')).toEqual({
      kind: 'unavailable',
    });
    expect(f).not.toHaveBeenCalled();
  });
});

describe('nonce must match the whole string (R1 M-01)', () => {
  it.each(['\n', '\r', '\r\n', '\u2028', '\u2029'])(
    'rejects a nonce with trailing %j',
    async (t) => {
      const f = vi
        .fn<typeof fetch>()
        .mockResolvedValue(res(200, { nonce: 'N'.repeat(42) + t, expiresAt: 1800000000 }));
      expect(await make(f).confirm(INPUT)).toEqual({ kind: 'error', reason: 'failed' });
      const g = vi
        .fn<typeof fetch>()
        .mockResolvedValue(res(200, { nonce: 'N'.repeat(43) + t, expiresAt: 1800000000 }));
      expect(await make(g).confirm(INPUT)).toEqual({ kind: 'error', reason: 'failed' });
    },
  );
});
