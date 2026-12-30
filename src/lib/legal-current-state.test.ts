import { describe, expect, it } from 'vitest';

import { PRIVACY_VERSION_EMAIL } from '@/constants/privacy-policy';
import { TERMS_VERSION } from '@/constants/terms-version';
import type { LegalCurrentResult } from '@/lib/devai-auth/client';
import { gateOf } from '@/lib/legal-current-state';
import { parseLegalCurrent, webSha256 } from '@/lib/legal-current';

const SHA = 'c'.repeat(64);

function okWith(terms: string, privacy: string): LegalCurrentResult {
  const current = parseLegalCurrent({
    serverTime: '2026-12-30T08:00:00Z',
    terms: {
      version: terms,
      effectiveAt: '2026-01-01T00:00:00Z',
      sha256: webSha256('terms', terms) ?? SHA,
      reagree: false,
    },
    privacy: {
      version: privacy,
      effectiveAt: '2026-12-30T08:00:00Z',
      sha256: webSha256('privacy', privacy) ?? SHA,
    },
    upcoming: [],
  });
  if (current === null) throw new Error('fixture must parse');
  return { kind: 'ok', current };
}

describe('gateOf: 새 가입을 열지 정한다', () => {
  it('아직 조회 중이면 loading이다', () => {
    expect(gateOf(null)).toEqual({ kind: 'loading' });
  });

  it('웹이 가진 버전이면 서버 버전을 ready로 준다', () => {
    expect(gateOf(okWith(TERMS_VERSION, PRIVACY_VERSION_EMAIL))).toEqual({
      kind: 'ready',
      versions: { termsVersion: TERMS_VERSION, privacyNoticeVersion: PRIVACY_VERSION_EMAIL },
    });
  });

  it('웹에 없는 버전이면 blocked다', () => {
    expect(gateOf(okWith('9.9', PRIVACY_VERSION_EMAIL))).toEqual({ kind: 'blocked' });
  });

  it.each([
    ['404(서버 미배포)', { kind: 'not_found' } as LegalCurrentResult],
    ['503·네트워크 실패', { kind: 'unavailable' } as LegalCurrentResult],
    ['형식 불일치', { kind: 'malformed' } as LegalCurrentResult],
  ])('%s이면 blocked다(새 가입만 막는다)', (_name, result) => {
    expect(gateOf(result)).toEqual({ kind: 'blocked' });
  });
});
