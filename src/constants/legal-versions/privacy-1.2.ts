// 개인정보 처리방침 1.2 버전 문서(RPL-393). 화면은 이 파일로 1.2를 만든다. 문구 원본은 아직 privacy-policy-hub.ts에 있다(분리 1단계).
import type { LegalDocument } from '../legal-document';
import type { LegalOwnerFields } from '../legal-owner-fields';
import { buildHubPrivacyPolicy } from '../privacy-policy-hub';

export const PRIVACY_DOCUMENT_1_2 = {
  type: 'privacy',
  version: '1.2',
  build: (fields: LegalOwnerFields): LegalDocument => buildHubPrivacyPolicy(fields),
} as const;
