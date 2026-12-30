// 가입 요청이 보내는 처리방침 버전의 전송 범위, 1.1 문서의 변경 전·후 문안, 409 TERMS_CHANGED 안내의 새로고침을 고정한다(RPL-673).
// 웹은 시행일로 적용 버전을 정하지 않는다(RPL-393). 적용 버전은 서버 응답이 정하고, 화면별 버전 표시는 privacy-previous-version.test.tsx가 본다.
// 모든 값은 합성 데이터다.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TermsChangedNotice } from '@/components/beta/TermsChangedNotice';
import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { PRIVACY_DOCUMENT_1_1 } from '@/constants/legal-versions/privacy-1.1';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

afterEach(() => {
  vi.useRealTimers();
});


describe('가입 요청 privacyNoticeVersion 전송 범위', () => {
  const ORIGIN = APPROVED_BETA_API_ORIGIN;
  const MARKER = 'synthetic-marker-0123456789';
  const AGREE = { ageConfirmed: true, termsAgreed: true, termsVersion: '1.0' };

  function client(replies: Response[]) {
    const fetchImpl = vi.fn(async () => replies.shift()!);
    const c = createDevAiAuthClient({
      origin: ORIGIN,
      enabled: true,
      signupOpen: true,
      googleOpen: true,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const bodyOf = (i: number) =>
      JSON.parse(String((fetchImpl.mock.calls[i] as unknown as [string, RequestInit])[1].body));
    return { c, bodyOf };
  }
  const created = () => new Response(JSON.stringify({ signupMarker: MARKER }), { status: 201 });

  it('이메일 가입 요청은 전달받은 적용 버전을 그대로 보낸다', async () => {
    const { c, bodyOf } = client([created()]);
    await c.signupByEmail({
      email: 'person@example.test',
      password: 'synthetic-pw-123',
      ...AGREE,
      privacyNoticeVersion: '1.1',
    });
    expect(bodyOf(0).privacyNoticeVersion).toBe('1.1');
  });

  it('아이디 가입 요청도 같은 필드를 보낸다', async () => {
    const { c, bodyOf } = client([new Response(null, { status: 201 })]);
    await c.signup({
      loginId: 'synthetic01',
      email: 'person@example.test',
      password: 'synthetic-pw-123',
      ...AGREE,
      privacyNoticeVersion: '1.0',
    });
    expect(bodyOf(0).privacyNoticeVersion).toBe('1.0');
  });

  it('Google 신규 가입 확인은 값을 보내고, 재동의 요청에는 보내지 않는다', async () => {
    const { c, bodyOf } = client([
      new Response(JSON.stringify({ accessToken: 'synthetic-access-a' }), { status: 200 }),
      new Response(JSON.stringify({ accessToken: 'synthetic-access-a' }), { status: 200 }),
    ]);
    await c.confirmGoogleSignup({ ...AGREE, privacyNoticeVersion: '1.0' });
    expect(bodyOf(0).privacyNoticeVersion).toBe('1.0');
    await c.confirmGoogleSignup({ termsAgreed: true, termsVersion: '1.0' });
    expect(bodyOf(1)).not.toHaveProperty('privacyNoticeVersion');
  });
});

describe('1.1 처리방침 문서의 머리말', () => {
  it('아이디 설명의 변경 전·후를 실제 문안대로 적는다', () => {
    const intro = PRIVACY_DOCUMENT_1_1.build().intro.map((block) =>
      block.kind === 'text' ? block.text : '',
    );
    const text = intro.join('\n');
    expect(text).toContain('변경 전(1.0): 아이디.');
    expect(text).toContain(
      '변경 후(1.1): 아이디(직접 정한 아이디. 이메일로 가입하면 서버가 만든 내부 아이디이며 화면에 보이지 않습니다).',
    );
  });
});

describe('409 TERMS_CHANGED 안내', () => {
  it('약관과 처리방침이 바뀌었다고 말하고 새로고침을 안내한다', () => {
    render(<TermsChangedNotice />);
    expect(screen.getByText('약관이나 개인정보 처리방침이 바뀌었습니다')).toBeVisible();
    expect(screen.getByText(/새로고침해 바뀐 내용을 확인한 뒤 다시 가입해 주세요/)).toBeVisible();
  });

  it('새로고침 버튼은 화면을 다시 불러온다', () => {
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, reload },
    });
    try {
      render(<TermsChangedNotice />);
      fireEvent.click(screen.getByRole('button', { name: '화면 새로 열기' }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });
});
