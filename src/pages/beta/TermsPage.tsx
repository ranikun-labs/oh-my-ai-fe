import { useState } from 'react';

import { LegalDocumentView, OtherVersion } from '@/components/beta/LegalDocumentView';
import { HUB_LEGAL_REVIEWED, hubPrivacyPublished } from '@/constants/document-hub-legal';
import { listDocumentPlaceholders } from '@/constants/legal-document';
import { LEGAL_OWNER_FIELDS, listBlankLegalFields } from '@/constants/legal-owner-fields';
import { buildTerms } from '@/constants/terms';
import { buildHubTerms, withHubTermsNotice } from '@/constants/terms-hub';
import { appliedTermsVersion, TERMS_VERSION, TERMS_VERSION_HUB } from '@/constants/terms-version';

// 이용약관(`/terms`). 문구는 constants/terms.ts에 있다. SPA 라우트로만 연다(prerender 대상 아님).
// 약관에서 운영자가 채우는 칸은 시행일뿐이다.
// 1.1은 처리방침 1.2와 같은 법률 확인 기록이 모두 확정됐을 때만 나온다(RPL-633).
// 맨 위 문서는 언제나 지금 적용 중인 버전이고, 가입 화면이 보내는 버전과 같다. 시행 전의 1.1은 그 아래에 예고로 펼쳐 둔다.
export function TermsPage() {
  const [applied] = useState(() => appliedTermsVersion());
  const current = buildTerms(LEGAL_OWNER_FIELDS);
  // HUB_LEGAL_REVIEWED를 여기서 직접 봐야 확정 전 빌드의 결과물에서 1.1 본문이 빠진다.
  const next =
    HUB_LEGAL_REVIEWED && hubPrivacyPublished() ? buildHubTerms(LEGAL_OWNER_FIELDS) : null;
  const inEffect = next !== null && applied === TERMS_VERSION_HUB;
  const doc =
    HUB_LEGAL_REVIEWED && next !== null
      ? inEffect
        ? next
        : withHubTermsNotice(current, next)
      : current;
  return (
    <>
      <LegalDocumentView
        id="terms"
        document={doc}
        draft={
          listBlankLegalFields(LEGAL_OWNER_FIELDS).includes('effectiveDate') ||
          listDocumentPlaceholders(doc).length > 0
        }
      />
      {next === null ? null : inEffect ? (
        <OtherVersion id="terms-previous" version={TERMS_VERSION} doc={current} />
      ) : (
        <OtherVersion
          id="terms-next"
          version={TERMS_VERSION_HUB}
          doc={next}
          summary={`예고: 이용약관 버전 ${TERMS_VERSION_HUB} (아직 시행 전)`}
          open
        />
      )}
    </>
  );
}
