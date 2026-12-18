// Google로 계속하기 시작 주소(RPL-557). 합성 값만 쓴다. 네트워크 요청은 없다(주소 문자열만 검사).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const flags = vi.hoisted(() => ({ auth: true, google: true }));

vi.mock('@/constants/devai-auth-flag', () => ({
  get DEVAI_AUTH_ENABLED() {
    return flags.auth;
  },
}));
vi.mock('@/constants/devai-google-flag', () => ({
  get DEVAI_GOOGLE_LOGIN_ENABLED() {
    return flags.google;
  },
}));

import { parseConsentEntry } from '@/lib/beta-api/consent-entry';
import { buildGoogleStartHref, googleLoginAvailable } from '@/lib/beta-api/google-login';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

const START = `${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/google/start`;
const HASH = 'a'.repeat(64);

describe('Google 시작 주소', () => {
  beforeEach(() => {
    flags.auth = true;
    flags.google = true;
    vi.stubEnv('VITE_BETA_API_ORIGIN', APPROVED_BETA_API_ORIGIN);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('웹 로그인(진입값 없음)은 쿼리 없는 시작 주소를 만든다', () => {
    expect(buildGoogleStartHref({ kind: 'none' })).toBe(START);
  });

  it('동의 진입값이 있으면 기존 쿼리를 그대로 붙인다(scope 포함)', () => {
    const parsed = parseConsentEntry(
      `?clientId=client_1&interactionUid=uid-1&bindingHash=${HASH}&scope=docs%3Aread%20search.run`,
    );
    expect(parsed.kind).toBe('ok');
    expect(buildGoogleStartHref(parsed)).toBe(
      `${START}?clientId=client_1&interactionUid=uid-1&bindingHash=${HASH}&scope=docs%3Aread+search.run`,
    );
  });

  it('잘못된 진입값이면 시작하지 않는다(null)', () => {
    expect(buildGoogleStartHref({ kind: 'invalid' })).toBeNull();
  });

  it('Google 스위치가 꺼지면 주소를 만들지 않는다', () => {
    flags.google = false;
    expect(googleLoginAvailable()).toBe(false);
    expect(buildGoogleStartHref({ kind: 'none' })).toBeNull();
  });

  it('인증 연결 스위치가 꺼지면 주소를 만들지 않는다', () => {
    flags.auth = false;
    expect(googleLoginAvailable()).toBe(false);
    expect(buildGoogleStartHref({ kind: 'none' })).toBeNull();
  });

  it('빌드 Origin이 승인 값과 다르거나 비어 있으면 꺼진다(fail-closed)', () => {
    vi.stubEnv('VITE_BETA_API_ORIGIN', 'https://other.example.test');
    expect(googleLoginAvailable()).toBe(false);
    expect(buildGoogleStartHref({ kind: 'none' })).toBeNull();
    vi.stubEnv('VITE_BETA_API_ORIGIN', '');
    expect(googleLoginAvailable()).toBe(false);
  });
});
