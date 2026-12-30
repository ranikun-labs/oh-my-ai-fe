// 개인정보 처리방침 1.0 버전 문서(RPL-393). 화면은 이 파일로 1.0을 만든다. 문구 원본은 아직 privacy-policy.ts에 있다(분리 1단계).
import type { LegalDocument } from '../legal-document';
import type { LegalOwnerFields } from '../legal-owner-fields';
import { buildPrivacyPolicy } from '../privacy-policy';

export const PRIVACY_DOCUMENT_1_0 = {
  type: 'privacy',
  version: '1.0',
  build: (fields: LegalOwnerFields): LegalDocument => buildPrivacyPolicy(fields),
} as const;
