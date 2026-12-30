// 처리방침 1.1 실제 시행일(2026-12-30, 한국 시간)로 적용 버전을 확인한다(RPL-673).
// 실제 값을 그대로 쓰는 시험이다. 날짜를 바꾸면 이 시험의 기대값도 함께 바꾼다.
import { describe, expect, it } from 'vitest';

import {
  EMAIL_PRIVACY_EFFECTIVE_DATE,
  EMAIL_PRIVACY_NOTICE_DATE,
  isCalendarDate,
  LEGAL_OWNER_FIELDS,
} from '@/constants/legal-owner-fields';
import { buildPrivacyPolicy, emailPrivacyPublished } from '@/constants/privacy-policy';

describe('처리방침 1.1 실제 시행일', () => {
  it('시행일은 2026-12-30이고 달력 날짜로 인정된다', () => {
    expect(EMAIL_PRIVACY_EFFECTIVE_DATE).toBe('2026-12-30');
    expect(emailPrivacyPublished(EMAIL_PRIVACY_EFFECTIVE_DATE)).toBe(true);
  });

});

describe('처리방침 1.1 변경 안내일', () => {
  it('변경 안내일은 2026-12-29이고 달력 날짜 형식이다', () => {
    expect(EMAIL_PRIVACY_NOTICE_DATE).toBe('2026-12-29');
    expect(isCalendarDate(EMAIL_PRIVACY_NOTICE_DATE)).toBe(true);
  });

  it('1.1 머리말의 시행일 옆에 변경 안내일이 시행 전후와 무관하게 나온다', () => {
    const meta = buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: true }).meta;
    expect(meta).toBe('시행일: 2026-12-30 · 변경 안내일: 2026-12-29 · 버전 1.1');
  });
});
