import { afterEach, describe, expect, it, vi } from 'vitest';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createLoginApi, parseLoginUrl } from '@/lib/beta-api/login';
import { clearAccessToken, getAccessToken, setAccessToken } from '@/lib/beta-api/session';
import { LOGIN_URL } from '@/constants/beta-api';

// 합성 값만 쓴다. 경로 문자열은 계약 근거(platform-services dev 717cd68)이며 운영 활성화가 아니다.
const URL_OK = `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/login`;
const INPUT = { userId: 'synthetic-id', password: 'synthetic-pw-!@#' };
const TOKEN = 'synthetic-access-token-abc';
const REFRESH = 'synthetic-refresh-token-zzz';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}
function errBody(status: number) {
  return { status, message: 'SERVER-INTERNAL-TEXT', data: null };
}

afterEach(() => {
  vi.restoreAllMocks();
  clearAccessToken();
});

// 회귀 보호: 운영 OFF 상태를 지킨다.
describe('login api: off by default (regression guard)', () => {
  it('keeps LOGIN_URL null when the build env is unset', () => {
    expect(LOGIN_URL).toBeNull();
  });

  it('makes zero network calls when the url is null', async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const result = await createLoginApi({ url: null, fetchImpl }).login(INPUT);
    expect(result).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    'https://evil.example.test/api/v1/auth/login',
    'http://api.devai.ranikunlabs.com/api/v1/auth/login',
    `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/login?x=1`,
    `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/login#h`,
    'https://user:pw@api.devai.ranikunlabs.com/api/v1/auth/login',
    '',
  ])('refuses to call a non-approved url %s', async (url) => {
    const fetchImpl = vi.fn<typeof fetch>();
    expect(parseLoginUrl(url)).toBeNull();
    expect((await createLoginApi({ url, fetchImpl }).login(INPUT)).kind).toBe('unavailable');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

// FAIL→PASS: login.ts 구현이 없거나 계약과 다르면 실패한다.
describe('login api: contract', () => {
  it('posts {userId,password} once with omit credentials and no cookie/referrer', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      json(200, {
        status: 200,
        message: 'ok',
        data: { accessToken: TOKEN, refreshToken: REFRESH },
      }),
    );
    const result = await createLoginApi({ url: URL_OK, fetchImpl }).login(INPUT);
    expect(result).toEqual({ kind: 'ok', accessToken: TOKEN });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(URL_OK);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('omit');
    expect(init?.referrerPolicy).toBe('no-referrer');
    expect(JSON.parse(String(init?.body))).toEqual({
      userId: INPUT.userId,
      password: INPUT.password,
    });
    expect(JSON.stringify(result)).not.toContain(REFRESH);
  });

  it.each([
    [400, 'invalid_input'],
    [401, 'bad_credentials'],
    [500, 'server'],
    [429, 'rate_limited'],
    [503, 'failed'],
    [423, 'failed'],
  ])('maps status %i to %s without reading the server message', async (status, reason) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(status, errBody(status)));
    const result = await createLoginApi({ url: URL_OK, fetchImpl }).login(INPUT);
    expect(result).toEqual({ kind: 'error', reason });
    expect(JSON.stringify(result)).not.toContain('SERVER-INTERNAL-TEXT');
  });

  it('maps a thrown fetch to network', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
    expect(await createLoginApi({ url: URL_OK, fetchImpl }).login(INPUT)).toEqual({
      kind: 'error',
      reason: 'network',
    });
  });

  it.each([
    ['empty accessToken', { data: { accessToken: '' } }],
    ['blank accessToken', { data: { accessToken: '   ' } }],
    ['numeric accessToken', { data: { accessToken: 123 } }],
    ['missing data', { status: 200 }],
    ['null data', { data: null }],
    ['array data', { data: [] }],
    ['accessToken with inner whitespace', { data: { accessToken: 'a b' } }],
    ['accessToken with newline', { data: { accessToken: 'a\nb' } }],
    ['array body', []],
    ['string body', 'x'],
  ])('treats a 200 with %s as malformed', async (_name, body) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json(200, body));
    expect(await createLoginApi({ url: URL_OK, fetchImpl }).login(INPUT)).toEqual({
      kind: 'error',
      reason: 'malformed',
    });
  });

  it('treats a non-JSON 200 as malformed', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>', { status: 200 }));
    expect(await createLoginApi({ url: URL_OK, fetchImpl }).login(INPUT)).toEqual({
      kind: 'error',
      reason: 'malformed',
    });
  });

  it('never writes the token or password to storage, console, or the url', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      json(200, {
        status: 200,
        message: 'ok',
        data: { accessToken: TOKEN, refreshToken: REFRESH },
      }),
    );
    await createLoginApi({ url: URL_OK, fetchImpl }).login(INPUT);
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain(TOKEN);
    expect(window.location.href).not.toContain(TOKEN);
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toMatch(/synthetic/);
    expect(String(fetchImpl.mock.calls[0]![0])).not.toContain(INPUT.password);
  });
});

describe('session: memory only', () => {
  it('holds the token in memory and clears it, without touching storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    expect(getAccessToken()).toBeNull();
    setAccessToken(TOKEN);
    expect(getAccessToken()).toBe(TOKEN);
    clearAccessToken();
    expect(getAccessToken()).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });
});
