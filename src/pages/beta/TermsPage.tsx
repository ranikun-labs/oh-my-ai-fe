import { LegalDocumentView } from '@/components/beta/LegalDocumentView';
import { LEGAL_OWNER_FIELDS, listBlankLegalFields } from '@/constants/legal-owner-fields';
import { buildTerms } from '@/constants/terms';

// 이용약관(`/terms`). 문구는 constants/terms.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
// 약관에서 운영자가 채우는 칸은 시행일뿐이다.
export function TermsPage() {
  return (
    <LegalDocumentView
      id="terms"
      document={buildTerms(LEGAL_OWNER_FIELDS)}
      draft={listBlankLegalFields(LEGAL_OWNER_FIELDS).includes('effectiveDate')}
    />
  );
}
