// 법률 화면 진입 파일에서 import를 따라가 src 안의 파일 집합을 구한다(RPL-647).
// 정적 import, export ... from, import 타입, 동적 import(), .json 가져오기를 모두 따른다.
// 저장소 안 경로인데 파일을 찾지 못하면 실패한다(목록 빠짐을 조용히 넘기지 않는다).
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const LEGAL_SCOPE_ENTRIES = [
  'src/pages/beta/TermsPage.tsx',
  'src/pages/beta/PrivacyPolicyPage.tsx',
  'src/components/beta/LegalDocumentView.tsx',
  'src/components/beta/SignupNotice.tsx',
  'src/components/beta/PublicNotice.tsx',
  'src/components/beta/TermsChangedNotice.tsx',
];

const SPEC_PATTERNS = [
  // import x from 'y', import { a } from 'y', import type {...} from 'y', import 'y'
  /\bimport\s+(?:[^'"();]*?\sfrom\s+)?['"]([^'"]+)['"]/g,
  // export { a } from 'y', export * from 'y'
  /\bexport\s[^'"();]*?\sfrom\s+['"]([^'"]+)['"]/g,
  // import('y')
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
];

const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

// 가져오기 주소를 파일 경로로 바꾼다. 저장소 안 주소(@/ 또는 ./ ../)만 대상이다. 못 찾으면 null.
export function resolveImport(root, fromFile, spec) {
  const clean = spec.split('?')[0];
  let base;
  if (clean.startsWith('@/')) base = path.join(root, 'src', clean.slice(2));
  else if (clean.startsWith('.')) base = path.resolve(path.dirname(fromFile), clean);
  else return undefined; // 패키지 이름: 저장소 밖
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.json`,
    `${base}.mjs`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  return candidates.find(isFile) ?? null;
}

// entries에서 닿는 src 파일 목록(저장소 기준 상대 경로, 슬래시). 못 찾는 저장소 안 import가 있으면 throw.
export function reachableSrcFiles(root, entries = LEGAL_SCOPE_ENTRIES) {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const pattern of SPEC_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        const spec = match[1];
        const target = resolveImport(root, file, spec);
        if (target === undefined) continue;
        if (target === null) {
          throw new Error(`import를 찾지 못했습니다: ${path.relative(root, file)} -> ${spec}`);
        }
        if (target.startsWith(path.join(root, 'src') + path.sep)) walk(target);
      }
    }
  };
  for (const entry of entries) {
    const file = path.join(root, entry);
    if (!isFile(file)) throw new Error(`진입 파일이 없습니다: ${entry}`);
    walk(file);
  }
  return [...seen].map((f) => path.relative(root, f).split(path.sep).join('/')).sort();
}
