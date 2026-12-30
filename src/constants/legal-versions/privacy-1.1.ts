// 개인정보 처리방침 1.1 버전 문서(RPL-393). 화면은 이 파일로 1.1을 만든다. 문구 원본은 아직 privacy-policy.ts에 있다(분리 1단계).
import type { LegalDocument } from '../legal-document';
import type { LegalOwnerFields } from '../legal-owner-fields';
import { buildPrivacyPolicy } from '../privacy-policy';

export const PRIVACY_DOCUMENT_1_1 = {
  type: 'privacy',
  version: '1.1',
  build: (fields: LegalOwnerFields): LegalDocument =>
    buildPrivacyPolicy(fields, { emailOnly: true }),
} as const;
