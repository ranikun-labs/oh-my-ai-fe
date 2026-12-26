import { LegalDocumentView } from '@/components/beta/LegalDocumentView';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import { LEGAL_OWNER_FIELDS, listBlankLegalFields } from '@/constants/legal-owner-fields';
import { buildHubTerms } from '@/constants/document-hub-candidates';
import { buildTerms } from '@/constants/terms';

// 이용약관(`/terms`). 문구는 constants/terms.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
// 약관에서 운영자가 채우는 칸은 시행일뿐이다.
export function TermsPage() {
  const doc =
    import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true'
      ? buildHubTerms(LEGAL_OWNER_FIELDS)
      : buildTerms(LEGAL_OWNER_FIELDS);
  return (
    <LegalDocumentView
      id="terms"
      document={doc}
      draft={
        listBlankLegalFields(LEGAL_OWNER_FIELDS).includes('effectiveDate') ||
        listDocumentPlaceholders(doc).length > 0
      }
    />
  );
}
