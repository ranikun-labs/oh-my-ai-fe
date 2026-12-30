import { LegalDocumentView, OtherVersion } from '@/components/beta/LegalDocumentView';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
} from '@/constants/legal-owner-fields';
import { HUB_PRIVACY_OWNER_FIXED, hubPrivacyPublished } from '@/constants/document-hub-legal';
import {
  emailPrivacyPublished,
  PRIVACY_VERSION_BEFORE_EMAIL,
  PRIVACY_VERSION_EMAIL,
} from '@/constants/privacy-policy';
import { PRIVACY_DOCUMENT_1_0 } from '@/constants/legal-versions/privacy-1.0';
import { PRIVACY_DOCUMENT_1_1 } from '@/constants/legal-versions/privacy-1.1';
import { PRIVACY_DOCUMENT_1_2 } from '@/constants/legal-versions/privacy-1.2';

// 개인정보 처리방침(`/privacy`). 문구는 constants/privacy-policy.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
// 1.1은 이메일 가입 시행일(EMAIL_PRIVACY_EFFECTIVE_DATE)이 정해졌을 때만 나온다. 가입 스위치와는 무관하다(RPL-673).
// 1.2는 법률 확인 기록(document-hub-legal.ts)이 모두 확정됐을 때만 나온다. 문서 허브가 열렸는지와 무관하다(RPL-633).
export function PrivacyPolicyPage() {
  const published = emailPrivacyPublished();
  const before = (published ? PRIVACY_DOCUMENT_1_1 : PRIVACY_DOCUMENT_1_0).build(
    LEGAL_OWNER_FIELDS,
  );
  // HUB_PRIVACY_OWNER_FIXED를 여기서 직접 봐야 확정 전 빌드의 결과물에서 1.2 본문이 빠진다.
  const hub = HUB_PRIVACY_OWNER_FIXED && hubPrivacyPublished();
  const doc =
    HUB_PRIVACY_OWNER_FIXED && hub ? PRIVACY_DOCUMENT_1_2.build(LEGAL_OWNER_FIELDS) : before;
  const draft =
    VISIT_STATISTICS_ENABLED === null ||
    listBlankLegalFields(LEGAL_OWNER_FIELDS).length > 0 ||
    listDocumentPlaceholders(doc).length > 0;
  return (
    <>
      <LegalDocumentView id="privacy" document={doc} draft={draft} />
      {hub ? (
        <OtherVersion id="privacy-previous-email" version={PRIVACY_VERSION_EMAIL} doc={before} />
      ) : null}
      {published ? (
        <OtherVersion
          id="privacy-previous"
          version={PRIVACY_VERSION_BEFORE_EMAIL}
          doc={PRIVACY_DOCUMENT_1_0.build(LEGAL_OWNER_FIELDS)}
        />
      ) : null}
    </>
  );
}
