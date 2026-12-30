// privacy 1.1 게시 문서(RPL-393). 문구는 src/legal/privacy-1.1.json 한 파일이 원본이다.
// 파일 바이트의 SHA-256을 빌드 때 계산해 서버 응답의 sha256과 맞춘다(vite.config.ts의 __LEGAL_SHA256__).
// 게시한 뒤에는 파일을 고치지 않는다. 바꾸려면 새 버전 파일을 만든다.
import raw from '@/legal/privacy-1.1.json?raw';

import type { LegalDocument } from '../legal-document';

export const PRIVACY_DOCUMENT_1_1 = {
  type: 'privacy',
  version: '1.1',
  file: 'src/legal/privacy-1.1.json',
  build: (): LegalDocument => JSON.parse(raw) as LegalDocument,
} as const;
