import { LegalDocumentView } from '@/components/beta/LegalDocumentView';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
} from '@/constants/legal-owner-fields';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';

// 개인정보 처리방침(`/privacy`). 문구는 constants/privacy-policy.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
export function PrivacyPolicyPage() {
  const doc = buildPrivacyPolicy(LEGAL_OWNER_FIELDS);
  return (
    <LegalDocumentView
      id="privacy"
      document={doc}
      draft={
        VISIT_STATISTICS_ENABLED === null ||
        listBlankLegalFields(LEGAL_OWNER_FIELDS).length > 0 ||
        listDocumentPlaceholders(doc).length > 0
      }
    />
  );
}
