// 문서 허브 후보 문구(src/constants/document-hub-candidates.ts)가 빌드 산출물에 들어 있는지 확인한다(RPL-633).
// 사용: node scripts/check-hub-off-bundle.mjs <dist 폴더> [--expect-candidates]
//   기본: 법률 확인 전이면 후보 문구가 하나도 없어야 한다. 확인 뒤에는 시행일에 따라 허브가 닫히거나 열리므로 0개이거나 모두여야 한다.
//   어느 쪽이어야 하는지는 빌드 중에 scripts/document-hub-gate.ts가 조건으로 확인한다.
//   --expect-candidates(허브를 여는 시험용 빌드): 후보 문구가 모두 있어야 통과한다.
// 처리방침 1.2와 이용약관 1.1 본문은 허브가 열렸는지와 무관하게 각각의 값 확정 상수(HUB_PRIVACY_OWNER_FIXED, HUB_TERMS_OWNER_FIXED)를 따로 따른다. false면 하나도 없어야 하고, true면 모두 있어야 한다.
// 표식은 후보 파일의 한글 문자열 리터럴 전부에서 뽑는다. 손으로 목록을 두지 않으므로 문구를 고쳐도 빠지지 않는다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CANDIDATE_SOURCE = path.resolve(HERE, '../src/constants/document-hub-candidates.ts');
export const PRIVACY_SOURCE = path.resolve(HERE, '../src/constants/privacy-policy-hub.ts');
export const TERMS_SOURCE = path.resolve(HERE, '../src/constants/terms-hub.ts');
export const LEGAL_SOURCE = path.resolve(HERE, '../src/constants/document-hub-legal.ts');
export const PUBLISHED_PRIVACY_1_2 = path.resolve(HERE, '../src/legal/privacy-1.2.json');

// 값 확정 여부. 선언을 읽지 못하면 통과시키지 않고 실패한다.
export function readOwnerFixed(source, name) {
  const pattern = new RegExp(`^export const ${name}: boolean = (true|false);$`, 'm');
  const found = source.match(pattern);
  if (!found) throw new Error(`[hub-bundle] ${name} 선언을 읽지 못했습니다.`);
  return found[1] === 'true';
}

// 처리방침 1.2와 이용약관 1.1 본문이 법률 확인 기록과 맞게 들어갔는지 본다. 맞으면 null.
// 허브 후보 문구의 수가 허용되는지 본다. 맞으면 null.
export function candidateBundleProblem(reviewed, expect, found, total) {
  if (found === total) return reviewed || expect ? null : '법률 확인 전인데 후보 문구가 있습니다.';
  if (expect) return `켠 빌드에 후보 문구가 ${total - found}개 없습니다.`;
  if (found > 0) return `후보 문구가 일부만(${found}/${total}개) 들어 있습니다.`;
  return null;
}

// 게시한 처리방침 1.2 문구(src/legal/privacy-1.2.json)는 이미 시행된 문서라 번들에 항상 모두 있어야 한다. 값 확정 상수와 무관하다.
export function publishedBundleProblem(label, found, total) {
  if (found < total) return `[hub-bundle] 게시한 ${label} 문구가 ${total - found}개 없습니다.`;
  return null;
}

// 게시 스냅샷(JSON)의 한글 문자열 전부. 번들에 그대로 들어간다고 본다.
export function snapshotLiterals(jsonText) {
  const found = new Set();
  const walk = (node) => {
    if (typeof node === 'string') {
      if (/[가-힣]/.test(node)) found.add(node);
    } else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') Object.values(node).forEach(walk);
  };
  walk(JSON.parse(jsonText));
  return [...found];
}

export function privacyBundleProblem(label, fixed, found, total) {
  if (!fixed && found > 0)
    return `[hub-bundle] 값이 확정되지 않았는데 ${label} 문구가 ${found}개 들어 있습니다.`;
  if (fixed && found < total)
    return `[hub-bundle] 값을 확정했는데 ${label} 문구가 ${total - found}개 없습니다.`;
  return null;
}

// 한글이 들어 있는 작은따옴표 문자열 리터럴. 주석 줄은 뺀다.
export function candidateLiterals(source) {
  const found = new Set();
  for (const line of source.split('\n')) {
    if (line.trimStart().startsWith('//')) continue;
    for (const match of line.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
      if (/[가-힣]/.test(match[1])) found.add(match[1]);
    }
  }
  return [...found];
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else if (/\.(js|html|css)$/.test(name)) yield full;
  }
}

export function findCandidates(distDir, markers) {
  const text = [...files(distDir)].map((file) => readFileSync(file, 'utf8')).join('\n');
  return markers.filter((marker) => text.includes(marker));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  const expect = process.argv.includes('--expect-candidates');
  if (!dir) {
    console.error('usage: node scripts/check-hub-off-bundle.mjs <dist> [--expect-candidates]');
    process.exit(2);
  }
  const markers = candidateLiterals(readFileSync(CANDIDATE_SOURCE, 'utf8'));
  const found = findCandidates(dir, markers);
  // 처리방침 1.2 문구와 약관 1.1 문구를 따로 센다. 두 파일이 같은 문구를 쓰면 약관 쪽에서 뺀다.
  const legal = readFileSync(LEGAL_SOURCE, 'utf8');
  const privacyLiterals = candidateLiterals(readFileSync(PRIVACY_SOURCE, 'utf8'));
  const privacySet = new Set(privacyLiterals);
  const termsLiterals = candidateLiterals(readFileSync(TERMS_SOURCE, 'utf8')).filter(
    (m) => !privacySet.has(m),
  );
  // 처리방침 1.2는 게시 스냅샷 전체 문자열을 기준으로 센다(확정 상수와 무관, 하나라도 빠지면 실패).
  const publishedLiterals = snapshotLiterals(readFileSync(PUBLISHED_PRIVACY_1_2, 'utf8'));
  const publishedFound = findCandidates(dir, publishedLiterals).length;
  const publishedProblem = publishedBundleProblem(
    '처리방침 1.2',
    publishedFound,
    publishedLiterals.length,
  );
  if (publishedProblem !== null) {
    console.error(publishedProblem);
    process.exit(1);
  }
  console.log(
    `[hub-bundle] 게시 처리방침 1.2 문구 ${publishedFound}/${publishedLiterals.length}개`,
  );
  // 이용약관 1.1 문구는 기존 확정 상수 규칙을 그대로 쓴다.
  const termsFixed = readOwnerFixed(legal, 'HUB_TERMS_OWNER_FIXED');
  const termsFound = findCandidates(dir, termsLiterals).length;
  const termsProblem = privacyBundleProblem(
    '이용약관 1.1',
    termsFixed,
    termsFound,
    termsLiterals.length,
  );
  if (termsProblem !== null) {
    console.error(termsProblem);
    process.exit(1);
  }
  console.log(`[hub-bundle] 이용약관 1.1 문구 ${termsFound}/${termsLiterals.length}개`);
  const reviewed = readOwnerFixed(legal, 'HUB_PRIVACY_OWNER_FIXED');
  const candidateProblem = candidateBundleProblem(reviewed, expect, found.length, markers.length);
  if (candidateProblem !== null) {
    console.error(`[hub-bundle] ${candidateProblem}`);
    process.exit(1);
  }
  console.log(`[hub-bundle] 허브 후보 문구 ${found.length}/${markers.length}개`);
}
