// 가입 요청의 privacyNoticeVersion과 처리방침 화면의 버전이 같은 한 곳(currentPrivacyVersion)에서 나오는지,
// 409 TERMS_CHANGED 안내가 새로고침을 안내하는지, 1.1 머리말이 변경 전·후를 실제 문안대로 적는지 고정한다(RPL-673).
// 시행일은 시험이 직접 넣는다. 실제 저장소의 값에 기대지 않는다. 모든 값은 합성 데이터다.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ date: null as string | null }));

vi.mock('@/constants/legal-owner-fields', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/constants/legal-owner-fields')>();
  return {
    ...mod,
    get EMAIL_PRIVACY_EFFECTIVE_DATE() {
      return state.date;
    },
  };
});

import { TermsChangedNotice } from '@/components/beta/TermsChangedNotice';
import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { currentPrivacyVersion, emailPrivacyPublished } from '@/constants/privacy-policy';
import { PrivacyPolicyPage } from '@/pages/beta/PrivacyPolicyPage';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

beforeEach(() => {
  state.date = null;
});

describe('처리방침 버전 단일 원본', () => {
  it('시행일이 없거나 비어 있거나 형식이 틀리면 1.0, 정해졌으면 1.1이다', () => {
    expect(currentPrivacyVersion()).toBe('1.0');
    state.date = '';
    expect(currentPrivacyVersion()).toBe('1.0');
    state.date = '2030-13-40';
    expect(currentPrivacyVersion()).toBe('1.0');
    state.date = '2030-01-31';
    expect(emailPrivacyPublished()).toBe(true);
    expect(currentPrivacyVersion()).toBe('1.1');
  });

  it('처리방침 화면이 보여 주는 현재 버전이 가입 요청 값과 같다', () => {
    for (const date of [null, '2030-01-31']) {
      state.date = date;
      const { container, unmount } = render(
        <MemoryRouter>
          <PrivacyPolicyPage />
        </MemoryRouter>,
      );
      expect(container.textContent).toContain(`버전 ${currentPrivacyVersion()}`);
      unmount();
    }
  });

  it('1.1 머리말은 변경 전 1.0과 변경 후 1.1의 아이디 설명을 실제 문안대로 나란히 적는다', () => {
    state.date = '2030-01-31';
    const { container } = render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('변경 전(1.0): 아이디.');
    expect(text).toContain(
      '변경 후(1.1): 아이디(직접 정한 아이디. 이메일로 가입하면 서버가 만든 내부 아이디이며 화면에 보이지 않습니다).',
    );
    expect(text).toContain(
      '아이디(직접 정한 아이디. 이메일로 가입하면 서버가 만든 내부 아이디이며 화면에 보이지 않습니다), 이메일',
    );
  });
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

  it('이메일 가입 요청은 화면이 보여 준 값을 그대로 보낸다', async () => {
    state.date = '2030-01-31';
    const { c, bodyOf } = client([created()]);
    await c.signupByEmail({
      email: 'person@example.test',
      password: 'synthetic-pw-123',
      ...AGREE,
      privacyNoticeVersion: currentPrivacyVersion(),
    });
    expect(bodyOf(0).privacyNoticeVersion).toBe('1.1');
  });

  it('아이디 가입 요청도 같은 값을 보낸다(시행일 없음 = 1.0)', async () => {
    const { c, bodyOf } = client([new Response(null, { status: 201 })]);
    await c.signup({
      loginId: 'synthetic01',
      email: 'person@example.test',
      password: 'synthetic-pw-123',
      ...AGREE,
      privacyNoticeVersion: currentPrivacyVersion(),
    });
    expect(bodyOf(0).privacyNoticeVersion).toBe('1.0');
  });

  it('Google 신규 가입 확인은 값을 보내고, 재동의 요청에는 보내지 않는다', async () => {
    state.date = '2030-01-31';
    const { c, bodyOf } = client([
      new Response(JSON.stringify({ accessToken: 'synthetic-access-a' }), { status: 200 }),
      new Response(JSON.stringify({ accessToken: 'synthetic-access-a' }), { status: 200 }),
    ]);
    await c.confirmGoogleSignup({
      ...AGREE,
      privacyNoticeVersion: currentPrivacyVersion(),
    });
    expect(bodyOf(0).privacyNoticeVersion).toBe('1.1');
    await c.confirmGoogleSignup({ termsAgreed: true, termsVersion: '1.0' });
    expect(bodyOf(1)).not.toHaveProperty('privacyNoticeVersion');
  });
});

describe('409 TERMS_CHANGED 안내', () => {
  it('약관과 처리방침이 바뀌었다고 말하고 새로고침 버튼을 보인다', () => {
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
