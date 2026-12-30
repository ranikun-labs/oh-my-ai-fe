import { LegalDocumentView, OtherVersion } from '@/components/beta/LegalDocumentView';
import { listDocumentPlaceholders, type LegalDocument } from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  listBlankLegalFields,
  VISIT_STATISTICS_ENABLED,
} from '@/constants/legal-owner-fields';
import { PRIVACY_DOCUMENT_1_0 } from '@/constants/legal-versions/privacy-1.0';
import { PRIVACY_DOCUMENT_1_1 } from '@/constants/legal-versions/privacy-1.1';
import { PRIVACY_DOCUMENT_1_2 } from '@/constants/legal-versions/privacy-1.2';
import { useLegalCurrentResult } from '@/lib/legal-current-state';

// 게시한 처리방침 파일(src/legal/*.json, 스냅샷)만 보여 준다. 어떤 버전을 보일지는 서버 응답의 유효 처리방침이 정한다.
// 서버 응답을 얻지 못하면 가장 최근에 게시한 1.2를 보인다. 웹은 시각으로 버전을 고르지 않는다(RPL-393).
// 방문 통계 문구가 문서에 들어 있는지 가리키는 문장(public-notice.ts의 고지와 같은 서비스 이름).
const ANALYTICS_SENTENCE = 'Cloudflare Web Analytics';
const PUBLISHED = [PRIVACY_DOCUMENT_1_2, PRIVACY_DOCUMENT_1_1, PRIVACY_DOCUMENT_1_0] as const;

function privacyDocumentFor(version: string | null): (typeof PUBLISHED)[number] {
  return PUBLISHED.find((doc) => doc.version === version) ?? PRIVACY_DOCUMENT_1_2;
}

// 현재 버전보다 오래된 버전만 접어 보여 준다. 서버가 아직 적용하지 않은 새 버전(예고)의 본문은 화면에 두지 않는다.
function olderThan(current: (typeof PUBLISHED)[number]) {
  return PUBLISHED.slice(PUBLISHED.indexOf(current) + 1);
}

export function PrivacyPolicyPage() {
  const result = useLegalCurrentResult();
  const version = result?.kind === 'ok' ? result.current.privacy.version : null;
  const current = privacyDocumentFor(version);
  const doc: LegalDocument = current.build();
  // 방문 통계 스위치가 게시한 문서와 어긋나면(스위치 참인데 문서에 문구가 없음) 초안으로 막아 둔다(RPL-393).
  const analyticsMismatch =
    VISIT_STATISTICS_ENABLED !== null &&
    VISIT_STATISTICS_ENABLED !== JSON.stringify(doc).includes(ANALYTICS_SENTENCE);
  const draft =
    VISIT_STATISTICS_ENABLED === null ||
    analyticsMismatch ||
    listBlankLegalFields(LEGAL_OWNER_FIELDS).length > 0 ||
    listDocumentPlaceholders(doc).length > 0;
  return (
    <>
      <LegalDocumentView id="privacy" document={doc} draft={draft} />
      {olderThan(current).map((other) => (
        <OtherVersion
          key={other.version}
          id={'privacy-version-' + other.version.replace('.', '-')}
          version={other.version}
          doc={other.build()}
        />
      ))}
    </>
  );
}
