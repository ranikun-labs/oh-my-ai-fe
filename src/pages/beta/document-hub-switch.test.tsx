// 문서 허브 열림 값(빌드가 넣는 상수)별 화면 문구(RPL-633). 정확히 'true'일 때만 후보가 보이고, 그 밖의 값은 모두 공개 문구다.
// 처리방침 본문은 서버가 정한 현재 버전(RPL-393)을 따른다. 허브 스위치 값으로 본문을 고르지 않는다.
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const legal = vi.hoisted(() => ({ privacy: '1.1', terms: '1.0' }));

// 서버 응답 대신 시험이 고른 현재 버전을 준다(화면은 이 훅으로만 버전을 읽는다).
vi.mock('@/lib/legal-current-state', () => ({
  useLegalCurrentResult: () => ({
    kind: 'ok',
    current: {
      serverTime: '2026-12-30T08:00:00Z',
      terms: {
        version: legal.terms,
        effectiveAt: '2026-01-01T00:00:00Z',
        sha256: '0'.repeat(64),
        reagree: false,
      },
      privacy: {
        version: legal.privacy,
        effectiveAt: '2026-01-01T00:00:00Z',
        sha256: '0'.repeat(64),
      },
      upcoming: [],
    },
  }),
}));

import { CANDIDATE_COPY } from '@/constants/document-hub-candidates';
import { PUBLISHED_COPY } from '@/constants/document-hub-copy';
import { HUB_PRIVACY_COPY } from '@/constants/privacy-policy-hub';
import { HUB_TERMS_COPY } from '@/constants/terms-hub';

const OFF_VALUES = ['', 'false', 'TRUE', 'true ', '1', ' true'];

async function renderPage(name: 'privacy' | 'terms' | 'guide' | 'connect') {
  const page =
    name === 'privacy'
      ? await import('@/pages/beta/PrivacyPolicyPage').then((m) => m.PrivacyPolicyPage)
      : name === 'terms'
        ? await import('@/pages/beta/TermsPage').then((m) => m.TermsPage)
        : name === 'guide'
          ? await import('@/pages/beta/GuidePage').then((m) => m.GuidePage)
          : await import('@/pages/beta/ConnectPage').then((m) => m.ConnectPage);
  const Page = page as () => ReactElement;
  return (
    render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>,
    ).container.textContent ?? ''
  );
}

describe('document hub switch values on the screens (RPL-633)', () => {
  beforeEach(() => {
    vi.resetModules();
    legal.privacy = '1.1';
    legal.terms = '1.0';
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(OFF_VALUES)(
    'shows the published privacy 1.1 and terms 1.0 copy for switch value %j',
    async (value) => {
      vi.stubEnv('DOCUMENT_HUB_OPEN', value);
      const privacy = await renderPage('privacy');
      expect(privacy).toContain(PUBLISHED_COPY.toolBullet);
      expect(privacy).not.toContain(HUB_PRIVACY_COPY.toolBullet);
      expect(privacy).not.toContain('문서 허브 호출 횟수 기록');
      const terms = await renderPage('terms');
      expect(terms).toContain(PUBLISHED_COPY.termsUse);
      expect(terms).not.toContain(HUB_TERMS_COPY.termsUse);
    },
  );

  it.each(OFF_VALUES)(
    'shows the published guide and connect copy for switch value %j',
    async (value) => {
      vi.stubEnv('DOCUMENT_HUB_OPEN', value);
      const guide = await renderPage('guide');
      expect(guide).toContain(PUBLISHED_COPY.guideLead);
      expect(guide).not.toContain(CANDIDATE_COPY.guideLead);
      const connect = await renderPage('connect');
      expect(connect).not.toContain(CANDIDATE_COPY.connectRemove);
    },
  );

  it('shows the privacy 1.2 hub copy when the server says 1.2, whatever the switch value', async () => {
    legal.privacy = '1.2';
    for (const value of ['', 'true', 'false']) {
      vi.unstubAllEnvs();
      vi.resetModules();
      vi.stubEnv('DOCUMENT_HUB_OPEN', value);
      const privacy = await renderPage('privacy');
      expect(privacy).toContain(HUB_PRIVACY_COPY.toolBullet);
      expect(privacy).toContain('버전 1.1 전체 내용 보기');
    }
  });

  it('shows the candidate guide copy only for exactly "true", and never the unreviewed privacy 1.2 or terms 1.1 on the policy pages', async () => {
    vi.stubEnv('DOCUMENT_HUB_OPEN', 'true');
    const privacy = await renderPage('privacy');
    expect(privacy).toContain(PUBLISHED_COPY.toolBullet);
    expect(privacy).not.toContain('문서 허브 호출 횟수 기록');
    const terms = await renderPage('terms');
    expect(terms).toContain(PUBLISHED_COPY.termsUse);
    expect(terms).not.toContain(HUB_TERMS_COPY.termsDisconnect);
    const guide = await renderPage('guide');
    expect(guide).toContain(CANDIDATE_COPY.guideWho);
  });
});
