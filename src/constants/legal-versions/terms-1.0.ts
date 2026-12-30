// 이용약관 1.0 버전 문서(RPL-393). 화면은 이 파일로 1.0을 만든다. 문구 원본은 아직 terms.ts에 있다(분리 1단계).
import type { LegalDocument } from '../legal-document';
import type { LegalOwnerFields } from '../legal-owner-fields';
import { buildTerms } from '../terms';

export const TERMS_DOCUMENT_1_0 = {
  type: 'terms',
  version: '1.0',
  build: (fields: LegalOwnerFields): LegalDocument => buildTerms(fields),
} as const;
