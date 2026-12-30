import { describe, expect, it, vi } from 'vitest';

import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { PRIVACY_VERSION_HUB } from '@/constants/privacy-policy';
import { TERMS_VERSION } from '@/constants/terms-version';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';
import {
  parseLegalCurrent,
  signupVersionsFrom,
  webSha256,
  type LegalCurrent,
} from '@/lib/legal-current';

const SHA = 'a'.repeat(64);
const VALID = {
  serverTime: '2026-12-30T08:00:00Z',
  terms: { version: '1.0', effectiveAt: '2026-01-01T00:00:00Z', sha256: SHA, reagree: false },
  privacy: { version: '1.2', effectiveAt: '2026-12-30T08:00:00Z', sha256: SHA },
  upcoming: [],
};

function fetchReturning(status: number, body?: unknown) {
  return vi.fn(async () =>
    body === undefined
      ? new Response(null, { status })
      : new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
  );
}

function clientWith(fetchImpl: unknown, enabled = true) {
  return createDevAiAuthClient({
    origin: APPROVED_BETA_API_ORIGIN,
    enabled,
    paths: DEVAI_AUTH_PATHS,
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
}

describe('parseLegalCurrent', () => {
  it('계약 형식을 그대로 받아들인다', () => {
    expect(parseLegalCurrent(VALID)).toEqual({
      ...VALID,
      terms: { ...VALID.terms, reagree: false },
    });
  });

  it('upcoming 항목을 type과 reagree와 함께 받는다', () => {
    const body = {
      ...VALID,
      upcoming: [
        {
          type: 'terms',
          version: '1.1',
          effectiveAt: '2026-12-31T08:00:00Z',
          sha256: SHA,
          reagree: true,
        },
      ],
    };
    expect(parseLegalCurrent(body)?.upcoming).toEqual(body.upcoming);
  });

  it.each([
    ['본문이 객체가 아님', null],
    ['serverTime 누락', { ...VALID, serverTime: undefined }],
    ['시각에 오프셋 없음', { ...VALID, serverTime: '2026-12-30T08:00:00' }],
    ['effectiveAt이 날짜 아님', { ...VALID, privacy: { ...VALID.privacy, effectiveAt: 'soon' } }],
    [
      'sha256 형식 틀림(대문자)',
      { ...VALID, privacy: { ...VALID.privacy, sha256: 'A'.repeat(64) } },
    ],
    ['sha256 길이 틀림', { ...VALID, privacy: { ...VALID.privacy, sha256: 'a'.repeat(63) } }],
    ['terms.reagree가 불리언 아님', { ...VALID, terms: { ...VALID.terms, reagree: 'no' } }],
    ['upcoming이 배열 아님', { ...VALID, upcoming: null }],
    [
      'upcoming type 알 수 없음',
      { ...VALID, upcoming: [{ ...VALID.privacy, type: 'email', reagree: false }] },
    ],
  ])('%s이면 null이다', (_name, body) => {
    expect(parseLegalCurrent(body)).toBeNull();
  });
});

describe('signupVersionsFrom', () => {
  // 서버 sha256은 웹이 게시한 파일의 해시와 같을 때만 가입을 연다. 시험은 웹 해시를 그대로 보낸다.
  const current = (terms: string, privacy: string, termsSha?: string): LegalCurrent =>
    parseLegalCurrent({
      ...VALID,
      terms: {
        ...VALID.terms,
        version: terms,
        sha256: termsSha ?? webSha256('terms', terms) ?? SHA,
      },
      privacy: { ...VALID.privacy, version: privacy, sha256: webSha256('privacy', privacy) ?? SHA },
    }) as LegalCurrent;

  it('웹이 가진 버전이면 서버 버전을 그대로 보낸다', () => {
    expect(signupVersionsFrom(current(TERMS_VERSION, PRIVACY_VERSION_HUB))).toEqual({
      termsVersion: TERMS_VERSION,
      privacyNoticeVersion: PRIVACY_VERSION_HUB,
    });
  });

  it('웹 파일과 해시가 다르면 null이다(새 가입 차단)', () => {
    expect(
      signupVersionsFrom(current(TERMS_VERSION, PRIVACY_VERSION_HUB, 'f'.repeat(64))),
    ).toBeNull();
  });

  it('웹에 없는 약관 버전이면 null이다(새 가입 차단)', () => {
    expect(signupVersionsFrom(current('9.9', PRIVACY_VERSION_HUB))).toBeNull();
  });

  it('웹에 없는 처리방침 버전이면 null이다(새 가입 차단)', () => {
    expect(signupVersionsFrom(current(TERMS_VERSION, '9.9'))).toBeNull();
  });
});

describe('createDevAiAuthClient.legalCurrent', () => {
  it('200과 계약 형식이면 ok이고 GET으로 공개 주소만 부른다', async () => {
    const fetchImpl = fetchReturning(200, VALID);
    const result = await clientWith(fetchImpl).legalCurrent();
    expect(result.kind).toBe('ok');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/legal/current`);
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('omit');
  });

  it('404는 not_found다(서버 기능이 아직 없음)', async () => {
    expect(await clientWith(fetchReturning(404, { error: 'NOT_FOUND' })).legalCurrent()).toEqual({
      kind: 'not_found',
    });
  });

  it('503과 그 밖의 실패는 unavailable이다', async () => {
    expect(await clientWith(fetchReturning(503, {})).legalCurrent()).toEqual({
      kind: 'unavailable',
    });
    expect(await clientWith(fetchReturning(500, {})).legalCurrent()).toEqual({
      kind: 'unavailable',
    });
  });

  it('네트워크 오류는 unavailable이다', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('network');
    });
    expect(await clientWith(fetchImpl).legalCurrent()).toEqual({ kind: 'unavailable' });
  });

  it('200이지만 형식이 다르면 malformed다', async () => {
    expect(await clientWith(fetchReturning(200, { terms: {} })).legalCurrent()).toEqual({
      kind: 'malformed',
    });
  });

  it('스위치가 꺼지면 fetch를 부르지 않는다', async () => {
    const fetchImpl = fetchReturning(200, VALID);
    expect(await clientWith(fetchImpl, false).legalCurrent()).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
