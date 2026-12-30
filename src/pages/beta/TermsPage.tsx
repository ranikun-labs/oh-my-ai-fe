import { LegalDocumentView } from '@/components/beta/LegalDocumentView';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import { LEGAL_OWNER_FIELDS, listBlankLegalFields } from '@/constants/legal-owner-fields';
import { TERMS_DOCUMENT_1_0 } from '@/constants/legal-versions/terms-1.0';

// 이용약관(`/terms`). 게시한 1.0 파일(src/legal/terms-1.0.json)을 그대로 보여 준다.
// 1.1은 아직 게시 전이라 여기 나오지 않는다. 게시할 때 파일을 만들고 이 화면을 바꾼다(RPL-393).
export function TermsPage() {
  const doc = TERMS_DOCUMENT_1_0.build();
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
