import { describe, expect, it, vi } from 'vitest';

import { LOGIN_AVAILABILITY } from '@/constants/availability';
import {
  CONSENT_CONFIRM_URL,
  CONSENT_REDIRECT_ORIGIN,
  CONSENT_TOKEN_URL,
  LOGIN_URL,
} from '@/constants/beta-api';
import { createConsentApi } from '@/lib/beta-api/consent';
import { createLoginApi } from '@/lib/beta-api/login';
import { resolveLoginConsentConfig } from '@/lib/beta-api/login-consent-config';
import { APPROVED_BETA_API_ORIGIN, APPROVED_OAUTH_ORIGIN } from '@/lib/beta-api/origin';

const A = APPROVED_BETA_API_ORIGIN;
const LOGIN = `${A}/api/v1/auth/login`;
const TOKEN = `${A}/api/v1/oauth/token`;
const CONFIRM = `${A}/api/v1/oauth/confirm`;

const K = {
  login: 'VITE_LOGIN_URL',
  token: 'VITE_CONSENT_TOKEN_URL',
  confirm: 'VITE_CONSENT_CONFIRM_URL',
  enabled: 'VITE_LOGIN_ENABLED',
  oauth: 'VITE_OAUTH_ISSUER_ORIGIN',
} as const;

const OFF = {
  loginUrl: null,
  consentTokenUrl: null,
  consentConfirmUrl: null,
  oauthOrigin: null,
  loginEnabled: false,
};

describe('login/consent env config (fail-closed)', () => {
  it('empty env resolves everything to null/OFF', () => {
    expect(resolveLoginConsentConfig({})).toEqual(OFF);
    expect(
      resolveLoginConsentConfig({ [K.login]: '', [K.token]: '', [K.confirm]: '', [K.enabled]: '' }),
    ).toEqual(OFF);
  });

  it('the build in this repo has no env, so constants stay OFF', () => {
    expect(LOGIN_URL).toBeNull();
    expect(CONSENT_TOKEN_URL).toBeNull();
    expect(CONSENT_CONFIRM_URL).toBeNull();
    expect(CONSENT_REDIRECT_ORIGIN).toBeNull();
    expect(LOGIN_AVAILABILITY).toBe('preparing');
  });

  it('accepts approved values', () => {
    expect(
      resolveLoginConsentConfig({
        [K.login]: LOGIN,
        [K.token]: TOKEN,
        [K.confirm]: CONFIRM,
        [K.oauth]: APPROVED_OAUTH_ORIGIN,
        [K.enabled]: 'true',
      }),
    ).toEqual({
      loginUrl: LOGIN,
      consentTokenUrl: TOKEN,
      consentConfirmUrl: CONFIRM,
      oauthOrigin: APPROVED_OAUTH_ORIGIN,
      loginEnabled: true,
    });
  });

  it.each([
    'https://evil.example.test/api/v1/auth/login',
    'http://api.devai.ranikunlabs.com/api/v1/auth/login',
    `${LOGIN}?x=1`,
    `${LOGIN}#h`,
    'https://user:pw@api.devai.ranikunlabs.com/api/v1/auth/login',
    `${A}:8443/api/v1/auth/login`,
    ` ${LOGIN}`,
    `${A}/a/../api/v1/auth/login`,
  ])('rejects non-pinned login url %s', (v) => {
    expect(resolveLoginConsentConfig({ [K.login]: v, [K.enabled]: 'true' })).toEqual(OFF);
  });

  it.each([
    `${APPROVED_OAUTH_ORIGIN}/`,
    `${APPROVED_OAUTH_ORIGIN}/path`,
    'http://oauth.devai.ranikunlabs.com',
    'https://evil.example.test',
    'https://user@oauth.devai.ranikunlabs.com',
    `${APPROVED_OAUTH_ORIGIN}:8443`,
  ])('rejects non-pinned oauth origin %s', (v) => {
    expect(resolveLoginConsentConfig({ [K.oauth]: v }).oauthOrigin).toBeNull();
  });

  it('consent urls are paired: one bad value nulls both', () => {
    for (const env of [
      { [K.token]: TOKEN },
      { [K.confirm]: CONFIRM },
      { [K.token]: TOKEN, [K.confirm]: 'https://evil.example.test/x' },
      { [K.token]: `${TOKEN}?a=1`, [K.confirm]: CONFIRM },
    ]) {
      const r = resolveLoginConsentConfig(env);
      expect(r.consentTokenUrl).toBeNull();
      expect(r.consentConfirmUrl).toBeNull();
    }
  });

  it.each(['TRUE', '1', 'True', ' true', 'yes', undefined])(
    'login switch %s stays OFF even with a valid url',
    (v) => {
      const env = { [K.login]: LOGIN, ...(v === undefined ? {} : { [K.enabled]: v }) };
      const r = resolveLoginConsentConfig(env);
      expect(r.loginUrl).toBe(LOGIN);
      expect(r.loginEnabled).toBe(false);
    },
  );

  it('switch true without a valid login url stays OFF', () => {
    expect(resolveLoginConsentConfig({ [K.enabled]: 'true' }).loginEnabled).toBe(false);
    expect(
      resolveLoginConsentConfig({ [K.enabled]: 'true', [K.login]: 'https://evil.example.test/x' })
        .loginEnabled,
    ).toBe(false);
  });
});

// 잘못된 호스트 설정이면 Bearer가 실린 요청이 한 건도 나가지 않아야 한다(env → 클라이언트 전 구간).
describe('bad host config sends zero requests', () => {
  const BAD = [
    'https://evil.example.com/api/v1/auth/login',
    'http://api.devai.ranikunlabs.com/api/v1/auth/login',
    'https://api.devai.ranikunlabs.com.evil.example/api/v1/auth/login',
  ];
  const REF = { clientId: 'c1', interactionUid: 'u1' };
  const INPUT = { ...REF, bindingHash: 'h', consentToken: 't', issuedWith: 'bearer-x' };

  function headersOf(f: ReturnType<typeof vi.fn>): string {
    return JSON.stringify(f.mock.calls);
  }

  it.each(BAD)('consent urls %s: fetch 0 calls, no Authorization', async (bad) => {
    const f = vi.fn<typeof fetch>();
    const cfg = resolveLoginConsentConfig({
      [K.token]: bad.replace('/auth/login', '/oauth/token'),
      [K.confirm]: bad.replace('/auth/login', '/oauth/confirm'),
    });
    expect(cfg.consentTokenUrl).toBeNull();
    const api = createConsentApi({
      targets: { confirmUrl: cfg.consentConfirmUrl, tokenUrl: cfg.consentTokenUrl },
      getBearer: () => 'bearer-x',
      fetchImpl: f,
    });
    expect((await api.issueToken(REF)).kind).toBe('unavailable');
    expect((await api.confirm(INPUT)).kind).toBe('unavailable');
    expect(f).not.toHaveBeenCalled();
    expect(headersOf(f)).not.toContain('Authorization');
  });

  it.each(BAD)('login url %s: fetch 0 calls', async (bad) => {
    const f = vi.fn<typeof fetch>();
    const cfg = resolveLoginConsentConfig({ [K.login]: bad, [K.enabled]: 'true' });
    expect(cfg.loginUrl).toBeNull();
    const r = await createLoginApi({ url: cfg.loginUrl, fetchImpl: f }).login({
      userId: 'synthetic-id',
      password: 'synthetic-pw',
    });
    expect(r.kind).toBe('unavailable');
    expect(f).not.toHaveBeenCalled();
  });

  it('one bad consent url blocks both (no Bearer to the good one either)', async () => {
    const f = vi.fn<typeof fetch>();
    const cfg = resolveLoginConsentConfig({ [K.token]: TOKEN, [K.confirm]: BAD[0]! });
    const api = createConsentApi({
      targets: { confirmUrl: cfg.consentConfirmUrl, tokenUrl: cfg.consentTokenUrl },
      getBearer: () => 'bearer-x',
      fetchImpl: f,
    });
    await api.issueToken(REF);
    await api.confirm(INPUT);
    expect(f).not.toHaveBeenCalled();
  });

  it('approved values: fetch goes to exactly the approved urls', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('{}', { status: 500 }));
    const cfg = resolveLoginConsentConfig({
      [K.login]: LOGIN,
      [K.token]: TOKEN,
      [K.confirm]: CONFIRM,
    });
    const api = createConsentApi({
      targets: { confirmUrl: cfg.consentConfirmUrl, tokenUrl: cfg.consentTokenUrl },
      getBearer: () => 'bearer-x',
      fetchImpl: f,
    });
    await api.issueToken(REF);
    await api.confirm(INPUT);
    await createLoginApi({ url: cfg.loginUrl, fetchImpl: f }).login({
      userId: 'synthetic-id',
      password: 'synthetic-pw',
    });
    expect(f.mock.calls.map((c) => c[0])).toEqual([TOKEN, CONFIRM, LOGIN]);
    const consentCalls = f.mock.calls.slice(0, 2);
    for (const c of consentCalls) {
      expect((c[1]!.headers as Record<string, string>).Authorization).toBe('Bearer bearer-x');
    }
  });
});

// R1 검수 m-01·m-02: 비정규 경로·인코딩·호스트 표기 우회는 모두 null이고 요청이 나가지 않는다.
describe('non-canonical url bypass attempts', () => {
  const H = 'api.devai.ranikunlabs.com';
  const CASES: [string, string][] = [
    ['duplicate slash', `https://${H}/api//v1/auth/login`],
    ['explicit default port', `https://${H}:443/api/v1/auth/login`],
    ['trailing dot host', `https://${H}./api/v1/auth/login`],
    ['uppercase host', `https://API.devai.ranikunlabs.com/api/v1/auth/login`],
    ['%2e%2e segment', `https://${H}/api/%2e%2e/api/v1/auth/login`],
    ['%2E segment', `https://${H}/api/%2E/v1/auth/login`],
    ['%2f', `https://${H}/api%2fv1/auth/login`],
    ['%5c', `https://${H}/api%5cv1/auth/login`],
    ['backslash', `https://${H}/api\\v1/auth/login`],
    ['tab', `https://${H}/api/v1/auth/\tlogin`],
    ['NUL', `https://${H}/api/v1/auth/login\u0000`],
    ['space', `https://${H}/api/v1/auth/ login`],
  ];

  it.each(CASES)('login/consent url (%s) -> null, fetch 0 calls', async (_n, bad) => {
    const f = vi.fn<typeof fetch>();
    const cfg = resolveLoginConsentConfig({
      [K.login]: bad,
      [K.token]: bad,
      [K.confirm]: bad,
      [K.enabled]: 'true',
    });
    expect(cfg).toEqual(OFF);
    const api = createConsentApi({
      targets: { confirmUrl: cfg.consentConfirmUrl, tokenUrl: cfg.consentTokenUrl },
      getBearer: () => 'bearer-x',
      fetchImpl: f,
    });
    await api.issueToken({ clientId: 'c', interactionUid: 'u' });
    await createLoginApi({ url: cfg.loginUrl, fetchImpl: f }).login({
      userId: 'synthetic-id',
      password: 'synthetic-pw',
    });
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    [':443', 'https://oauth.devai.ranikunlabs.com:443'],
    ['trailing dot', 'https://oauth.devai.ranikunlabs.com.'],
    ['uppercase', 'https://OAUTH.devai.ranikunlabs.com'],
  ])('oauth origin (%s) -> null', (_n, v) => {
    expect(resolveLoginConsentConfig({ [K.oauth]: v }).oauthOrigin).toBeNull();
  });
});
