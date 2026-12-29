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
// emailOnly는 라우터가 이메일 가입 화면(EMAIL_SIGNUP_OPEN)과 같은 판정으로 넘긴다(RPL-673).
export function PrivacyPolicyPage({ emailOnly = false }: { emailOnly?: boolean }) {
  const doc =
    import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true'
      ? buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)
      : buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly });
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
