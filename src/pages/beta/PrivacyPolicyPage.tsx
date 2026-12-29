import { LegalDocumentBody, LegalDocumentView } from '@/components/beta/LegalDocumentView';
import type { LegalDocument } from '@/constants/legal-document';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
} from '@/constants/legal-owner-fields';
import { HUB_LEGAL_REVIEWED, hubPrivacyPublished } from '@/constants/document-hub-legal';
import {
  buildPrivacyPolicy,
  emailPrivacyPublished,
  PRIVACY_VERSION_BEFORE_EMAIL,
  PRIVACY_VERSION_EMAIL,
} from '@/constants/privacy-policy';
import { buildHubPrivacyPolicy } from '@/constants/privacy-policy-hub';

// 이전 버전 전체 내용. 지금 문서 아래에 접혀 있고, 요약은 버튼처럼 키보드로 열 수 있다(RPL-673).
function PreviousVersion({
  id,
  version,
  doc,
}: {
  id: string;
  version: string;
  doc: LegalDocument;
}) {
  return (
    <div className="beta-section">
      <details className="beta-panel legal-previous">
        <summary>버전 {version} 전체 내용 보기</summary>
        <article aria-label={`${doc.title} 버전 ${version} 전체 내용`} className="legal-document">
          <p className="beta-note">{doc.meta}</p>
          <LegalDocumentBody id={id} document={doc} />
        </article>
      </details>
    </div>
  );
}

// 개인정보 처리방침(`/privacy`). 문구는 constants/privacy-policy.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
// 1.1은 이메일 가입 시행일(EMAIL_PRIVACY_EFFECTIVE_DATE)이 정해졌을 때만 나온다. 가입 스위치와는 무관하다(RPL-673).
// 1.2는 법률 확인 기록(document-hub-legal.ts)이 모두 확정됐을 때만 나온다. 문서 허브 스위치와 무관하다(RPL-633).
export function PrivacyPolicyPage() {
  const published = emailPrivacyPublished();
  const before = buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: published });
  // HUB_LEGAL_REVIEWED를 여기서 직접 봐야 확정 전 빌드의 결과물에서 1.2 본문이 빠진다.
  const hub = HUB_LEGAL_REVIEWED && hubPrivacyPublished();
  const doc = HUB_LEGAL_REVIEWED && hub ? buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS) : before;
  const draft =
    VISIT_STATISTICS_ENABLED === null ||
    listBlankLegalFields(LEGAL_OWNER_FIELDS).length > 0 ||
    listDocumentPlaceholders(doc).length > 0;
  return (
    <>
      <LegalDocumentView id="privacy" document={doc} draft={draft} />
      {hub ? (
        <PreviousVersion id="privacy-previous-email" version={PRIVACY_VERSION_EMAIL} doc={before} />
      ) : null}
      {published ? (
        <PreviousVersion
          id="privacy-previous"
          version={PRIVACY_VERSION_BEFORE_EMAIL}
          doc={buildPrivacyPolicy(LEGAL_OWNER_FIELDS)}
        />
      ) : null}
    </>
  );
}
