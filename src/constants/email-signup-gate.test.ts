// 이메일로만 가입하는 화면(RPL-673) 스위치를 켠 운영 빌드의 승인 값·안내·시행일 검사를 고정한다.
// 시험은 실제 저장소의 시행일(EMAIL_PRIVACY_EFFECTIVE_DATE)에 기대지 않는다. 값과 오늘 날짜를 직접 넣는다.
import { describe, expect, it } from 'vitest';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

import {
  currentLegalHash,
  findEmailPrivacyDateError,
  findEmailSignupGateError,
  koreaToday,
} from '../../scripts/legal-fields-gate';
import { EMAIL_ONLY_SIGNUP_NOTICE_ITEMS } from './signup-notice';

const CURRENT = 'a'.repeat(64);
const OLD = 'b'.repeat(64);
const TODAY = '2030-12-31';
const DATE = '2030-01-31';
const base = {
  mode: 'production',
  root: '/r',
  outDir: 'dist',
  currentHash: CURRENT,
  signupFlag: 'true' as unknown,
  apiOrigin: APPROVED_BETA_API_ORIGIN as string | null,
  privacyDate: DATE as string | null,
  today: TODAY,
};

describe('이메일 가입 스위치 꺼짐', () => {
  it('승인 값이 없거나 틀리고 시행일이 비어도 통과한다', () => {
    for (const emailFlag of [undefined, '', 'false', 'TRUE', 'true ', '1', true]) {
      expect(
        findEmailSignupGateError({
          ...base,
          emailFlag,
          approvedHash: undefined,
          privacyDate: null,
        }),
      ).toBeNull();
      expect(findEmailSignupGateError({ ...base, emailFlag, approvedHash: OLD })).toBeNull();
    }
  });
});

describe('이메일 가입 스위치 켜짐 (운영 빌드)', () => {
  const on = (
    approvedHash: unknown,
    items?: readonly { label: string; text: string }[],
    privacyDate: string | null = DATE,
    today: string = TODAY,
  ) =>
    findEmailSignupGateError({
      ...base,
      emailFlag: 'true',
      approvedHash,
      items,
      privacyDate,
      today,
    });

  it('현재 문안 해시와 같은 승인 값이고 시행일이 지났으면 통과한다', () => {
    expect(on(CURRENT)).toBeNull();
  });

  it('옛 승인 값이면 실패한다', () => {
    expect(on(OLD)).toContain('승인 값과 다릅니다');
  });

  it('승인 값이 한 글자만 달라도 실패한다', () => {
    expect(on(CURRENT.slice(0, 63) + 'b')).toContain('승인 값과 다릅니다');
  });

  it('승인 값이 없으면 실패한다', () => {
    expect(on(undefined)).toContain('DEVAI_LEGAL_APPROVED_SHA256');
    expect(on('   ')).toContain('DEVAI_LEGAL_APPROVED_SHA256');
  });

  it('형식이 틀리면(대문자, 짧음, 줄바꿈) 실패한다', () => {
    expect(on('A'.repeat(64))).toContain('형식이 틀립니다');
    expect(on('a'.repeat(63))).toContain('형식이 틀립니다');
    expect(on(CURRENT + '\n')).toContain('형식이 틀립니다');
  });

  it('현재 문안 지문을 계산하지 못하면 실패한다', () => {
    expect(
      findEmailSignupGateError({
        ...base,
        emailFlag: 'true',
        approvedHash: CURRENT,
        currentHash: null,
      }),
    ).toContain('법률 문구 파일을 읽지 못했습니다');
  });

  it('가입이 열리지 않은 빌드에서 스위치만 켜면 실패한다', () => {
    expect(
      findEmailSignupGateError({
        ...base,
        emailFlag: 'true',
        approvedHash: CURRENT,
        signupFlag: undefined,
      }),
    ).toContain('[email-signup-gate]');
    expect(
      findEmailSignupGateError({
        ...base,
        emailFlag: 'true',
        approvedHash: CURRENT,
        apiOrigin: null,
      }),
    ).toContain('[email-signup-gate]');
  });

  it('시행일이 비었거나 달력 날짜가 아니면 실패한다', () => {
    expect(on(CURRENT, undefined, null)).toContain('[email-privacy-date]');
    expect(on(CURRENT, undefined, '2030-13-01')).toContain('[email-privacy-date]');
    expect(on(CURRENT, undefined, '2030-02-30')).toContain('[email-privacy-date]');
  });

  it('시행일이 오늘(한국 시간)보다 뒤면 실패하고, 같은 날이면 통과한다', () => {
    expect(on(CURRENT, undefined, '2031-01-01', TODAY)).toContain('오늘(한국 시간)보다 뒤입니다');
    expect(on(CURRENT, undefined, TODAY, TODAY)).toBeNull();
  });

  it('안내의 받는 정보에 아이디가 들어가면 실패한다', () => {
    const bad = EMAIL_ONLY_SIGNUP_NOTICE_ITEMS.map((item) =>
      item.label === '받는 정보:' ? { ...item, text: '아이디, 이메일, 비밀번호' } : item,
    );
    expect(on(CURRENT, bad)).toContain('[email-signup-notice]');
  });

  it('받는 정보 항목이 없어도 실패한다', () => {
    expect(on(CURRENT, [])).toContain('[email-signup-notice]');
  });

  it('시험용 임시 폴더 빌드(e2e-mock)는 예외로 통과한다', () => {
    expect(
      findEmailSignupGateError({
        ...base,
        mode: 'e2e-mock',
        outDir: 'node_modules/.cache/devai-e2e-mock',
        emailFlag: 'true',
        approvedHash: undefined,
        privacyDate: null,
      }),
    ).toBeNull();
  });
});

describe('처리방침 시행일 형식 검사(스위치와 무관)', () => {
  it('빈칸과 달력 날짜는 통과하고, 잘못된 날짜는 실패한다', () => {
    expect(findEmailPrivacyDateError(null)).toBeNull();
    expect(findEmailPrivacyDateError(DATE)).toBeNull();
    expect(findEmailPrivacyDateError('2030-02-30')).toContain('[email-privacy-date]');
    expect(findEmailPrivacyDateError('2030/01/31')).toContain('[email-privacy-date]');
  });
});

describe('한국 시간 오늘 날짜', () => {
  it('UTC 자정 전 시각이어도 한국 날짜로 센다', () => {
    expect(koreaToday(Date.UTC(2026, 11, 28, 16, 0, 0))).toBe('2026-12-29');
    expect(koreaToday(Date.UTC(2026, 11, 28, 14, 59, 0))).toBe('2026-12-28');
  });
});

describe('실제 저장소 문안 지문', () => {
  it('현재 파일로 계산한 지문을 승인 값으로 넣으면 켜진 운영 빌드가 통과한다', () => {
    const hash = currentLegalHash(process.cwd());
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(
      findEmailSignupGateError({
        mode: 'production',
        root: process.cwd(),
        outDir: 'dist',
        emailFlag: 'true',
        signupFlag: 'true',
        apiOrigin: APPROVED_BETA_API_ORIGIN,
        approvedHash: hash,
        currentHash: hash,
        privacyDate: DATE,
        today: TODAY,
      }),
    ).toBeNull();
  });
});
