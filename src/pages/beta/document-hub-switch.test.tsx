// 문서 허브 열림 값(빌드가 넣는 상수)별 화면 문구(RPL-633). 정확히 'true'일 때만 후보가 보이고, 그 밖의 값은 모두 공개 문구다.
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { CANDIDATE_COPY } from '@/constants/document-hub-candidates';
import { PUBLISHED_COPY } from '@/constants/document-hub-copy';
import { HUB_PRIVACY_COPY } from '@/constants/privacy-policy-hub';
import { HUB_TERMS_COPY } from '@/constants/terms-hub';

// 실행 시각 조건은 document-hub-gate.test.ts가 고정한다. 여기서는 빌드 값별 문구만 본다.
vi.mock('@/constants/document-hub-open', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/constants/document-hub-open')>();
  return { ...mod, documentHubOpenNow: () => true };
});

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
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(OFF_VALUES)(
    'shows the published privacy and terms copy for switch value %j',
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

  it('shows the candidate guide copy only for exactly "true", and never the unreviewed privacy 1.2 or terms 1.1', async () => {
    vi.stubEnv('DOCUMENT_HUB_OPEN', 'true');
    const privacy = await renderPage('privacy');
    // 처리방침 1.2는 허브가 열렸는지가 아니라 법률 확인 기록으로만 나온다.
    expect(privacy).toContain(PUBLISHED_COPY.toolBullet);
    expect(privacy).not.toContain('문서 허브 호출 횟수 기록');
    const terms = await renderPage('terms');
    expect(terms).toContain(PUBLISHED_COPY.termsUse);
    expect(terms).not.toContain(HUB_TERMS_COPY.termsDisconnect);
    const guide = await renderPage('guide');
    expect(guide).toContain(CANDIDATE_COPY.guideWho);
  });
});
