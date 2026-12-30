// 승인된 약관·처리방침 문구의 지문(RPL-647). 값은 Cloudflare 빌드 변수 DEVAI_LEGAL_APPROVED_SHA256에 Owner가 넣는다.
// 문구가 한 글자라도 바뀌면 해시가 바뀌고, deploy:build는 승인 값과 다르면 실패한다.
// `pnpm legal:hash`는 지금 파일의 해시를 출력만 한다(읽기 전용).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 해시 대상: 법률 화면(/privacy, /terms, 가입 고지)이 import로 닿는 파일 중 문구·표시를 담는 파일.
// 목록 빠짐은 scripts/legal-hash.test.mjs가 막는다.
export const LEGAL_FILES = [
  'src/constants/document-hub-candidates.ts',
  'src/constants/document-hub-copy.ts',
  'src/components/beta/LegalDocumentView.tsx',
  'src/components/beta/PublicNotice.tsx',
  'src/components/beta/SignupNotice.tsx',
  'src/components/beta/TermsChangedNotice.tsx',
  'src/constants/document-hub-legal.ts',
  'src/constants/legal-document.ts',
  'src/constants/legal-owner-fields.ts',
  'src/constants/legal-periods.ts',
  'src/constants/privacy-policy-hub.ts',
  'src/constants/privacy-policy.ts',
  'src/constants/public-notice.ts',
  'src/constants/signup-notice.ts',
  'src/constants/terms-hub.ts',
  'src/constants/terms-version.ts',
  'src/constants/terms.ts',
  'src/pages/beta/PrivacyPolicyPage.tsx',
  'src/pages/beta/TermsPage.tsx',
  'src/styles/legal.css',
];

// 법률 화면이 import로 닿지만 문구·표시 조건을 담지 않는 파일. 이유를 적어 둔다.
// 대상 기준: 문구, 시행일, 버전, 표시 조건, 표시 스타일 중 하나라도 바꿀 수 있으면 LEGAL_FILES에 넣는다.
export const LEGAL_EXCLUDED = {
  'src/constants/routes.ts': '경로 상수만 있다(주소 문자열). 문구·시행일·표시 조건을 담지 않는다.',
};

export const LEGAL_HASH_VAR = 'DEVAI_LEGAL_APPROVED_SHA256';

// 경로순으로 "경로 길이\n경로\n내용 길이\n내용"을 이어 붙여 해시한다. 경계가 섞이지 않는다.
export function legalHash(files) {
  const hash = createHash('sha256');
  for (const name of [...LEGAL_FILES].sort()) {
    const content = files[name];
    if (typeof content !== 'string') throw new Error(`legal file missing: ${name}`);
    const bytes = Buffer.from(content, 'utf8');
    const pathBytes = Buffer.from(name, 'utf8');
    hash.update(`${pathBytes.length}\n`);
    hash.update(pathBytes);
    hash.update(`\n${bytes.length}\n`);
    hash.update(bytes);
    hash.update('\n');
  }
  return hash.digest('hex');
}

// 승인 값 형식: 소문자 16진수 64자(legalHash 출력과 같은 모양). 앞뒤 빈칸과 대문자는 허용하지 않는다.
export const HASH_FORMAT = /^[0-9a-f]{64}$/;

export function readLegalFiles(root) {
  const files = {};
  for (const name of LEGAL_FILES) files[name] = readFileSync(path.join(root, name), 'utf8');
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try {
    console.log(legalHash(readLegalFiles(root)));
  } catch (error) {
    console.error(`[legal:hash] 법률 문구 파일을 읽지 못했습니다: ${error.message}`);
    process.exit(1);
  }
}
