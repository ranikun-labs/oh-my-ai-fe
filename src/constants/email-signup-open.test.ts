import { describe, expect, it } from 'vitest';

import { EMAIL_SIGNUP_OPEN } from '@/constants/email-signup-open';

describe('이메일 가입 스위치(RPL-673)', () => {
  it('설정이 없으면 꺼져 있다. 꺼진 빌드는 가입 화면이 지금과 같다', () => {
    expect(EMAIL_SIGNUP_OPEN).toBe(false);
  });
});
