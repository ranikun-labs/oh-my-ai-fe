// 처리방침 1.1 실제 시행일(2026-12-30, 한국 시간)로 적용 버전을 확인한다(RPL-673).
// 실제 값을 그대로 쓰는 시험이다. 날짜를 바꾸면 이 시험의 기대값도 함께 바꾼다.
import { describe, expect, it } from 'vitest';

import { EMAIL_PRIVACY_EFFECTIVE_DATE } from '@/constants/legal-owner-fields';
import { appliedPrivacyVersion, emailPrivacyPublished } from '@/constants/privacy-policy';

describe('처리방침 1.1 실제 시행일', () => {
  it('시행일은 2026-12-30이고 달력 날짜로 인정된다', () => {
    expect(EMAIL_PRIVACY_EFFECTIVE_DATE).toBe('2026-12-30');
    expect(emailPrivacyPublished(EMAIL_PRIVACY_EFFECTIVE_DATE)).toBe(true);
  });

  it('12-29 한국 시간 23:59까지는 1.0이 적용 중이고, 1.1은 예고로만 보인다', () => {
    const lastMinute = new Date('2026-12-29T14:59:00Z');
    expect(appliedPrivacyVersion(EMAIL_PRIVACY_EFFECTIVE_DATE, lastMinute)).toBe('1.0');
    expect(emailPrivacyPublished(EMAIL_PRIVACY_EFFECTIVE_DATE)).toBe(true);
  });

  it('12-30 한국 시간 00:00부터 1.1이 적용된다', () => {
    const start = new Date('2026-12-29T15:00:00Z');
    expect(appliedPrivacyVersion(EMAIL_PRIVACY_EFFECTIVE_DATE, start)).toBe('1.1');
  });
});
