// 가입 요청이 보낼 "지금 적용 중인" 처리방침 버전, 화면을 연 순간 고정, 처리방침 화면의 예고 표기,
// 409 TERMS_CHANGED 안내의 새로고침, 1.1 머리말의 변경 전·후 문안을 고정한다(RPL-673).
// 시행일은 시험이 직접 넣는다. 실제 저장소의 값에 기대지 않는다. 모든 값은 합성 데이터다.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ date: null as string | null }));

// 이 시험들은 처리방침 1.2와 이용약관 1.1을 게시하지 않은 화면을 본다. 실제 기록의 게시 판정은 privacy-policy-hub.test.tsx가 고정한다.
vi.mock('@/constants/document-hub-legal', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/constants/document-hub-legal')>();
  const privacy = { ...mod.PRIVACY_HUB_LEGAL, ownerFixed: false };
  const terms = { ...mod.TERMS_HUB_LEGAL, ownerFixed: false };
  return {
    ...mod,
    HUB_PRIVACY_OWNER_FIXED: false,
    HUB_TERMS_OWNER_FIXED: false,
    PRIVACY_HUB_LEGAL: privacy,
    TERMS_HUB_LEGAL: terms,
    hubPrivacyPublished: (legal = privacy) => mod.hubPrivacyPublished(legal),
    hubTermsPublished: (legal = terms) => mod.hubTermsPublished(legal),
  };
});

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
import {
  appliedPrivacyVersion,
  emailPrivacyPublished,
  koreaToday,
} from '@/constants/privacy-policy';
import { findEmailPrivacyDateError } from '../../scripts/legal-fields-gate';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';
import { usePrivacyVersionAtOpen } from '@/lib/privacy-version-at-open';
import { PrivacyPolicyPage } from '@/pages/beta/PrivacyPolicyPage';

// 2030-01-31 00:00 한국 시간 = 2030-01-30T15:00:00Z. 전날 23:59 한국 시간 = 2030-01-30T14:59:00Z.
const BEFORE_DAY = new Date('2030-01-30T14:59:00Z');
const DAY_START = new Date('2030-01-30T15:00:00Z');

beforeEach(() => {
  state.date = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('시행일 판정', () => {
  it('시행일이 비었거나 형식이 틀리거나 앞뒤에 빈칸이 있으면 예고가 아니다', () => {
    for (const bad of [null, '', '2030-13-40', ' 2030-01-31', '2030-01-31 ']) {
      expect(emailPrivacyPublished(bad)).toBe(false);
    }
    expect(emailPrivacyPublished('2030-01-31')).toBe(true);
  });

  it('앞뒤 빈칸이 있는 시행일은 빌드 검사가 거부한다', () => {
    expect(findEmailPrivacyDateError(' 2030-01-31')).toMatch(/\[email-privacy-date\]/);
    expect(findEmailPrivacyDateError('2030-01-31')).toBeNull();
  });

  it('한국 시간 날짜는 UTC 자정이 아니라 한국 자정에 바뀐다', () => {
    expect(koreaToday(BEFORE_DAY)).toBe('2030-01-30');
    expect(koreaToday(DAY_START)).toBe('2030-01-31');
  });

  it('적용 버전은 시행일 전날 23:59에는 1.0, 당일 0시부터 1.1이다', () => {
    expect(appliedPrivacyVersion('2030-01-31', BEFORE_DAY)).toBe('1.0');
    expect(appliedPrivacyVersion('2030-01-31', DAY_START)).toBe('1.1');
  });

  it('시행일이 없거나 형식이 틀리면 날짜와 무관하게 1.0이다', () => {
    expect(appliedPrivacyVersion(null, DAY_START)).toBe('1.0');
    expect(appliedPrivacyVersion(' 2030-01-31', DAY_START)).toBe('1.0');
  });
});

describe('화면을 연 순간의 적용 버전', () => {
  function Probe() {
    return <output data-testid="version">{usePrivacyVersionAtOpen()}</output>;
  }

  it('연 뒤 자정을 넘겨도 처음 정한 값을 유지하고, 새로 열면 새 값을 받는다', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    state.date = '2030-01-31';
    vi.setSystemTime(BEFORE_DAY);
    const { rerender, unmount } = render(<Probe />);
    expect(screen.getByTestId('version').textContent).toBe('1.0');

    vi.setSystemTime(DAY_START);
    rerender(<Probe />);
    expect(screen.getByTestId('version').textContent).toBe('1.0');
    unmount();

    render(<Probe />);
    expect(screen.getByTestId('version').textContent).toBe('1.1');
  });
});

describe('처리방침 화면의 예고 표기', () => {
  it('시행일이 없으면 1.0만 보이고 1.1 예고와 1.0 접힘 영역은 없다', () => {
    const { container } = render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>,
    );
    expect(container.textContent).toContain('버전 1.0');
    expect(container.textContent).not.toContain('버전 1.1');
    expect(container.querySelector('details')).toBeNull();
  });

  it('시행일이 정해지면 1.1을 보이고, 시행 전 고정 문장과 맨 아래 1.0 영역을 함께 둔다', () => {
    state.date = '2030-01-31';
    const { container } = render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('버전 1.1');
    expect(text).toContain('시행일 전까지는 이 화면 맨 아래의 1.0이 적용됩니다.');
    expect(container.querySelector('summary')?.textContent).toBe('버전 1.0 전체 내용 보기');
    expect(container.querySelector('details article')?.getAttribute('aria-label')).toMatch(
      /버전 1\.0 전체 내용$/,
    );
  });

  it('1.1 머리말은 아이디 설명의 변경 전·후를 실제 문안대로 나란히 적는다', () => {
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
