import { LegalDocumentBody, LegalDocumentView } from '@/components/beta/LegalDocumentView';
import type { LegalDocument } from '@/constants/legal-document';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
} from '@/constants/legal-owner-fields';
import { buildHubPrivacyPolicy } from '@/constants/document-hub-candidates';
import {
  buildPrivacyPolicy,
  emailPrivacyPublished,
  PRIVACY_VERSION_BEFORE_EMAIL,
} from '@/constants/privacy-policy';

// 버전 1.0 전체 내용. 1.1 화면 맨 아래에 접혀 있고, 요약은 버튼처럼 키보드로 열 수 있다(RPL-673).
function PreviousVersion({ doc }: { doc: LegalDocument }) {
  return (
    <div className="beta-section">
      <details className="beta-panel legal-previous">
        <summary>버전 {PRIVACY_VERSION_BEFORE_EMAIL} 전체 내용 보기</summary>
        <article
          aria-label={`${doc.title} 버전 ${PRIVACY_VERSION_BEFORE_EMAIL} 전체 내용`}
          className="legal-document"
        >
          <p className="beta-note">{doc.meta}</p>
          <LegalDocumentBody id="privacy-previous" document={doc} />
        </article>
      </details>
    </div>
  );
}

// 개인정보 처리방침(`/privacy`). 문구는 constants/privacy-policy.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
// 1.1은 이메일 가입 시행일(EMAIL_PRIVACY_EFFECTIVE_DATE)이 정해졌을 때만 나온다. 가입 스위치와는 무관하다(RPL-673).
export function PrivacyPolicyPage() {
  const hub = import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true';
  const published = emailPrivacyPublished();
  const doc = hub
    ? buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)
    : buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: published });
  const previous = !hub && published ? buildPrivacyPolicy(LEGAL_OWNER_FIELDS) : null;
  const draft =
    VISIT_STATISTICS_ENABLED === null ||
    listBlankLegalFields(LEGAL_OWNER_FIELDS).length > 0 ||
    listDocumentPlaceholders(doc).length > 0;
  return (
    <>
      <LegalDocumentView id="privacy" document={doc} draft={draft} />
      {previous ? <PreviousVersion doc={previous} /> : null}
    </>
  );
}
