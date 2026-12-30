// 이용약관 1.1의 예고 화면, 적용 시각, 가입이 보내는 버전, 빌드 검사를 고정한다(RPL-633).
// 확정 기록은 시험이 직접 넣는다. 날짜는 합성 값이며 실제 시행일이 아니다.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ legal: null as unknown, terms: '1.0', privacy: '1.1' }));
const mocks = vi.hoisted(() => ({ signup: vi.fn(), confirm: vi.fn() }));

vi.mock('@/constants/document-hub-legal', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/constants/document-hub-legal')>();
  const current = () => (state.legal ?? mod.TERMS_HUB_LEGAL) as typeof mod.TERMS_HUB_LEGAL;
  return {
    ...mod,
    get HUB_TERMS_OWNER_FIXED() {
      return current().ownerFixed;
    },
    get TERMS_HUB_LEGAL() {
      return current();
    },
    get PRIVACY_HUB_LEGAL() {
      // 처리방침 1.2는 같은 시험 기록(DONE)의 시각을 따른다. 약관과 같은 순간에 바뀌는지 본다.
      return (state.legal ?? mod.PRIVACY_HUB_LEGAL) as typeof mod.PRIVACY_HUB_LEGAL;
    },
    hubPrivacyPublished: (
      legal = (state.legal ?? mod.PRIVACY_HUB_LEGAL) as typeof mod.PRIVACY_HUB_LEGAL,
    ) => mod.hubPrivacyPublished(legal),
    hubTermsPublished: (legal = current()) => mod.hubTermsPublished(legal),
  };
});
vi.mock('@/lib/devai-auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/devai-auth')>()),
  devAiAuth: {
    isAvailable: () => true,
    getStatus: () => 'signed_out',
    subscribe: () => () => {},
    signupByEmail: mocks.signup,
    // 서버가 알려 준 현재 버전(RPL-393). 가입 화면은 이 값을 보낸다.
    legalCurrent: async () => {
      // 웹이 게시한 파일의 해시와 같은 값을 준다(가입은 해시가 같을 때만 열린다).
      const { webSha256 } = await import('@/lib/legal-current');
      return {
        kind: 'ok',
        current: {
          serverTime: '2026-12-30T08:00:00Z',
          terms: {
            version: state.terms,
            effectiveAt: '2026-01-01T00:00:00Z',
            sha256: webSha256('terms', state.terms) ?? '',
            reagree: false,
          },
          privacy: {
            version: state.privacy,
            effectiveAt: '2026-01-01T00:00:00Z',
            sha256: webSha256('privacy', state.privacy) ?? '',
          },
          upcoming: [],
        },
      };
    },
    getGoogleSignup: async () => ({
      kind: 'ok',
      view: {
        kind: 'signup',
        maskedEmail: 'a***@example.test',
        termsVersion: state.terms,
        ageRequired: true,
        expiresIn: 600,
      },
    }),
    confirmGoogleSignup: mocks.confirm,
  },
}));
vi.mock('@/lib/beta-api/google-login', () => ({
  googleLoginAvailable: () => true,
  buildGoogleStartHref: () => 'https://api.example.test/google/start',
}));

import { findHubTermsGateError } from '../../scripts/document-hub-gate';
import { EmailOnlySignupForm } from '@/pages/beta/EmailOnlySignupPage';
import { retryLegalCurrent } from '@/lib/legal-current-state';
import { GoogleSignupConfirmPage } from '@/pages/beta/GoogleSignupConfirmPage';
import { TermsPage } from '@/pages/beta/TermsPage';

import type { HubLegalRecord } from './document-hub-legal';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';
import { buildTerms } from './terms';
import { buildHubTerms, HUB_TERMS_COPY } from './terms-hub';
import { TERMS_VERSION } from './terms-version';

const yes = (days: number) => ({ days, fixed: true });
const DONE: HubLegalRecord = {
  ownerFixed: true,
  effectiveDate: '2030-03-10',
  effectiveTime: '18:00',
  noticeDate: '2030-03-01',
  periods: { backup: yes(35), withdrawal: yes(5), deletionMark: yes(40) },
};

function at(now: Date) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
}
const topText = (container: HTMLElement) => container.querySelector('article')?.textContent ?? '';

beforeEach(() => {
  state.legal = null;
  state.terms = '1.0';
  mocks.signup.mockReset().mockResolvedValue({ kind: 'error', reason: 'failed' });
  mocks.confirm.mockReset().mockResolvedValue({ kind: 'error', reason: 'failed' });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('법률 기록이 비어 있는 지금', () => {
  it('공개된 약관만 보이고, 예고도 1.1도 없다', () => {
    const { container } = render(<TermsPage />);
    expect(topText(container)).toContain(buildTerms(LEGAL_OWNER_FIELDS).meta);
    expect(container.textContent).not.toMatch(/예고|1\.1|문서 허브|확인 중/);
    expect(container.querySelector('details')).toBeNull();
  });

  it('기록이 하나라도 덜 찼으면 1.0에 머문다', () => {
    state.legal = { ...DONE, ownerFixed: false };
    at(new Date('2030-03-10T09:00:00Z'));
    const { container } = render(<TermsPage />);
    expect(container.textContent).not.toContain('1.1');
  });
});

describe('기록이 모두 확정됐을 때', () => {
  beforeEach(() => {
    state.legal = DONE;
  });

  it('1.1은 두 조항과 머리말만 1.0과 다르다', () => {
    const before = buildTerms(LEGAL_OWNER_FIELDS);
    const after = buildHubTerms(LEGAL_OWNER_FIELDS, DONE);
    const texts = (doc: typeof before) =>
      doc.sections.flatMap((s) =>
        s.blocks.map((b) => (b.kind === 'text' ? b.text : JSON.stringify(b))),
      );
    const old = texts(before);
    expect(texts(after).filter((text, i) => text !== old[i])).toEqual([
      HUB_TERMS_COPY.termsUse,
      HUB_TERMS_COPY.termsDisconnect,
    ]);
    // 웹에서 하는 일만 조건 없이 적고, AI의 글 접근 문장에는 늘 "열린 뒤"가 붙는다.
    for (const text of Object.values(HUB_TERMS_COPY))
      for (const sentence of text.split('. '))
        if (/AI[가는].*글/.test(sentence)) expect(sentence).toContain('글 기능이 열린 뒤');
  });

  // 서버가 정한 버전을 가입 화면이 그대로 보낸다. 웹은 시각으로 버전을 고르지 않는다(RPL-393).
  it.each([
    ['서버가 약관 1.0·처리방침 1.1이라고 할 때', '1.0', '1.1'],
    ['서버가 약관 1.0·처리방침 1.2라고 할 때', '1.0', '1.2'],
  ])('%s 가입 화면은 그 버전을 보낸다', async (_n, terms, privacy) => {
    state.terms = terms;
    state.privacy = privacy;
    // 서버 응답이 바뀌었으니 저장된 조회 결과를 버리고 새로 받는다.
    await retryLegalCurrent();
    const page = render(<TermsPage />);
    expect(topText(page.container)).toContain(`버전 ${TERMS_VERSION}`);
    page.unmount();

    const email = render(
      <MemoryRouter>
        <EmailOnlySignupForm />
      </MemoryRouter>,
    );
    const fill = (id: string, value: string) =>
      fireEvent.change(document.getElementById(id)!, { target: { value } });
    fill('signup-email', 'a@example.test');
    fill('signup-password', 'synthetic-pass-123');
    fill('signup-password-confirm', 'synthetic-pass-123');
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    await act(async () => {
      fireEvent.submit(email.container.querySelector('form')!);
    });
    expect(mocks.signup).toHaveBeenCalledWith(
      expect.objectContaining({ termsVersion: terms, privacyNoticeVersion: privacy }),
    );
    email.unmount();

    const google = await act(async () =>
      render(
        <MemoryRouter initialEntries={['/login/google/confirm?result=signup_confirm']}>
          <GoogleSignupConfirmPage />
        </MemoryRouter>,
      ),
    );
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    await act(async () => {
      fireEvent.submit(google.container.querySelector('form')!);
    });
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ termsVersion: terms, privacyNoticeVersion: privacy }),
    );
  });
});

describe('빌드 검사', () => {
  it('날짜를 다 채워도 약관의 [확인 중]이 남아 있으면 운영 빌드가 실패한다', () => {
    const build = { mode: 'production', root: '/repo', outDir: 'dist' };
    const terms = buildHubTerms(LEGAL_OWNER_FIELDS, DONE);
    expect(findHubTermsGateError(build, DONE, [terms])).toMatch(/확정 전 표시\(Dev AI 이용약관\)/);
    // 저장소가 넘기는 기본 문서 목록에도 약관이 들어 있다.
    expect(findHubTermsGateError(build, DONE)).toMatch(/확정 전 표시\(Dev AI 이용약관\)/);
  });
});
