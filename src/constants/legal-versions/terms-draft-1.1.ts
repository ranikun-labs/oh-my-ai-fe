// 이용약관 1.1 초안 빌더(RPL-393). 아직 게시하지 않았다. 게시할 때 이 빌더의 결과를 src/legal/terms-1.1.json으로 굳힌다.
// 게시 파일이 없으므로 화면은 이 모듈을 쓰지 않는다. [확인 중] 칸이 남아 있다.
import type { LegalDocument } from '../legal-document';
import type { LegalOwnerFields } from '../legal-owner-fields';
import { buildHubTerms } from '../terms-hub';

export const TERMS_DRAFT_1_1 = {
  type: 'terms',
  version: '1.1',
  build: (fields: LegalOwnerFields): LegalDocument => buildHubTerms(fields),
} as const;
