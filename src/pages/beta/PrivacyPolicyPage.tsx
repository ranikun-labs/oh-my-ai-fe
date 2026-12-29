import { LegalDocumentView } from '@/components/beta/LegalDocumentView';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
} from '@/constants/legal-owner-fields';
import { buildHubPrivacyPolicy } from '@/constants/document-hub-candidates';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';

// 개인정보 처리방침(`/privacy`). 문구는 constants/privacy-policy.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
export function PrivacyPolicyPage() {
  const doc =
    import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true'
      ? buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)
      : buildPrivacyPolicy(LEGAL_OWNER_FIELDS, {
          emailOnly: import.meta.env.VITE_DEVAI_EMAIL_SIGNUP_ENABLED === 'true',
        });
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
