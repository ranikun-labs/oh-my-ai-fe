// 방문 통계 문구는 스위치 하나로 바닥글과 처리방침에서 함께 넣고 뺀다(RPL-626).
import { renderToString } from 'react-dom/server';
import { vi, describe, expect, it } from 'vitest';

import { PRIVACY_DOCUMENT_1_2 } from '@/constants/legal-versions/privacy-1.2';

// 시행일 값에 기대지 않도록 이메일 처리방침 시행일을 빈칸으로 고정한다(RPL-673).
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

vi.mock('@/constants/legal-owner-fields', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/constants/legal-owner-fields')>()),
  EMAIL_PRIVACY_EFFECTIVE_DATE: null,
}));

// null(미확인)이면 문구를 유지한다.
describe.each([true, false, null])('방문 통계 스위치가 %s일 때', (value) => {
  const enabled = value !== false;
  it('바닥글과 처리방침의 표시가 스위치와 같다', async () => {
    vi.resetModules();
    vi.doMock('@/constants/legal-owner-fields', async (importOriginal) => ({
      ...(await importOriginal<typeof import('@/constants/legal-owner-fields')>()),
      VISIT_STATISTICS_ENABLED: value,
      EMAIL_PRIVACY_EFFECTIVE_DATE: null,
    }));
    const { StaticRouter } = await import('react-router');
    const { AppRouter } = await import('@/app/AppRouter');
    const { PublicNotice } = await import('@/components/beta/PublicNotice');
    const count = (html: string) => html.split('Cloudflare Web Analytics').length - 1;
    const at = (path: string) =>
      renderToString(
        <StaticRouter location={path}>
          <AppRouter />
        </StaticRouter>,
      );
    // 게시한 처리방침(src/legal 스냅샷)에는 방문 통계 본문이 없을 수 있다. 바닥글은 홈에만 있으므로(RPL-633) 처리방침 화면에는 본문만 센다.
    // 스위치가 참인데 게시 문서에 본문이 없으면 화면은 초안으로 막힌다(아래 시험).
    const publishedHasBody = JSON.stringify(PRIVACY_DOCUMENT_1_2.build()).includes(
      'Cloudflare Web Analytics',
    );
    expect(count(at('/privacy'))).toBe(publishedHasBody ? 1 : 0);
    if (value === true && !publishedHasBody) expect(at('/privacy')).toContain('초안이에요');
    expect(count(at('/'))).toBe(enabled ? 1 : 0);
    expect(count(at('/connect'))).toBe(0);
    const notice = renderToString(
      <StaticRouter location="/">
        <PublicNotice />
      </StaticRouter>,
    );
    expect(count(notice)).toBe(enabled ? 1 : 0);
    expect(notice.includes('방문 통계')).toBe(enabled);
    vi.doUnmock('@/constants/legal-owner-fields');
  });
});
