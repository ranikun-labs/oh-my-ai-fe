// 승인된 약관·처리방침 문구의 지문(RPL-647). 비교 기준은 저장소 파일 scripts/legal-approved.json 하나다(Owner 2026-12-30).
// 문구가 한 글자라도 바뀌면 해시가 바뀌고, 파일과 다르면 deploy:build·vite build·시험이 실패한다.
// 이 파일은 임시 기준이다. 로그인 서버의 법률 목록(RPL-393, platform-services PR 263)으로 옮겨 가면 삭제한다.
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
  'src/constants/legal-versions/privacy-1.0.ts',
  'src/constants/legal-versions/privacy-1.1.ts',
  'src/constants/legal-versions/privacy-1.2.ts',
  'src/constants/legal-versions/terms-1.0.ts',
  'src/constants/privacy-policy-hub.ts',
  'src/constants/privacy-policy.ts',
  'src/constants/public-notice.ts',
  'src/constants/signup-notice.ts',
  'src/constants/terms-hub.ts',
  'src/constants/terms-version.ts',
  'src/constants/terms.ts',
  'src/lib/legal-current-state.ts',
  'src/lib/legal-current.ts',
  'src/legal/privacy-1.0.json',
  'src/legal/privacy-1.1.json',
  'src/legal/privacy-1.2.json',
  'src/legal/terms-1.0.json',
  'src/pages/beta/PrivacyPolicyPage.tsx',
  'src/pages/beta/TermsPage.tsx',
  'src/styles/legal.css',
];

// 법률 화면이 import로 닿지만 문구·표시 조건을 담지 않는 파일. 이유를 적어 둔다.
// 대상 기준: 문구, 시행일, 버전, 표시 조건, 표시 스타일 중 하나라도 바꿀 수 있으면 LEGAL_FILES에 넣는다.
export const LEGAL_EXCLUDED = {
  'src/constants/routes.ts': '경로 상수만 있다(주소 문자열). 문구·시행일·표시 조건을 담지 않는다.',
  'src/constants/devai-auth-flag.ts':
    '인증 클라이언트 켜기 스위치 하나다. 문구·시행일·버전이 없다.',
  'src/constants/devai-auth.ts':
    '인증 화면의 입력 검사 상수(길이 등)와 안내 조건이다. 법률 문구·시행일·버전이 없다.',
  'src/constants/service-open-rule.ts':
    '기본 기능 공개 여부 규칙이다(RPL-673). 법률 문구·시행일·버전이 없다.',
  'src/constants/service-open.ts':
    '기본 기능 공개 값 하나를 내보낸다. 법률 문구·시행일·버전이 없다.',
  'src/lib/beta-api/consent-entry.ts':
    '동의 요청 진입 로직이다. 버전과 문구는 서버 현재 법률 값을 받아 쓴다(하드코딩 없음).',
  'src/lib/beta-api/consent.ts':
    '동의 요청 전송 로직이다. 버전과 문구는 서버 현재 법률 값을 받아 쓴다(하드코딩 없음).',
  'src/lib/beta-api/origin.ts': 'API 주소 검사 로직이다. 법률 문구·시행일·버전이 없다.',
  'src/lib/beta-api/rate-limit.ts': '요청 횟수 제한 로직이다. 법률 문구·시행일·버전이 없다.',
  'src/lib/devai-auth/account-label.ts': '계정 표시 이름 로직이다. 법률 문구·시행일·버전이 없다.',
  'src/lib/devai-auth/client.ts':
    '인증 API 클라이언트다. 법률 문구·시행일·버전이 없다(응답 본문은 계약 검증만 한다).',
  'src/lib/devai-auth/index.ts': '인증 모듈 진입점 재내보내기다. 법률 문구·시행일·버전이 없다.',
  'src/lib/devai-auth/signup-marker.ts': '가입 표식 저장 로직이다. 법률 문구·시행일·버전이 없다.',
  'src/constants/legal-versions/terms-draft-1.1.ts':
    '약관 1.1 초안 빌더다. 아직 게시하지 않았고 화면이 쓰지 않는다. 게시할 때 src/legal/terms-1.1.json을 만들고 목록에 넣는다.',
};

// 비교 기준 파일(저장소 경로). 환경 변수는 읽지 않는다.
export const LEGAL_APPROVED_FILE = 'scripts/legal-approved.json';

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

// 승인 파일의 sha256 값. 파일이 없거나 JSON이 깨졌으면 null(판정에서 실패로 처리한다). 값은 출력하지 않는다.
export function readLegalApproved(root) {
  try {
    const parsed = JSON.parse(readFileSync(path.join(root, LEGAL_APPROVED_FILE), 'utf8'));
    return typeof parsed?.sha256 === 'string' ? parsed.sha256 : null;
  } catch {
    return null;
  }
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
