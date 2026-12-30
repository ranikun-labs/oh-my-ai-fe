// 이용약관 1.1 버전 문서(RPL-393). 화면은 이 파일로 1.1을 만든다. 문구 원본은 아직 terms-hub.ts에 있다(분리 1단계).
import type { LegalDocument } from '../legal-document';
import type { LegalOwnerFields } from '../legal-owner-fields';
import { buildHubTerms } from '../terms-hub';

export const TERMS_DOCUMENT_1_1 = {
  type: 'terms',
  version: '1.1',
  build: (fields: LegalOwnerFields): LegalDocument => buildHubTerms(fields),
} as const;
