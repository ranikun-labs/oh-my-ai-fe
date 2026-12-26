// 문서 허브 후보 문구(src/constants/document-hub-candidates.ts)가 빌드 산출물에 들어 있는지 확인한다(RPL-633).
// 사용: node scripts/check-hub-off-bundle.mjs <dist 폴더> [--expect-candidates]
//   기본(꺼진 운영 빌드): 후보 문구가 하나라도 있으면 실패한다.
//   --expect-candidates(켠 시험용 빌드): 후보 문구가 모두 있어야 통과한다.
// 표식은 후보 파일의 한글 문자열 리터럴 전부에서 뽑는다. 손으로 목록을 두지 않으므로 문구를 고쳐도 빠지지 않는다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CANDIDATE_SOURCE = path.resolve(HERE, '../src/constants/document-hub-candidates.ts');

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
  if (expect) {
    const missing = markers.filter((m) => !found.includes(m));
    if (missing.length > 0) {
      console.error(`[hub-bundle] 켠 빌드에 후보 문구가 ${missing.length}개 없습니다.`);
      process.exit(1);
    }
    console.log(`[hub-bundle] 켠 빌드: 후보 문구 ${found.length}/${markers.length}개 확인`);
  } else {
    if (found.length > 0) {
      console.error(`[hub-bundle] 꺼진 빌드에 미공개 후보 문구가 ${found.length}개 있습니다.`);
      process.exit(1);
    }
    console.log(`[hub-bundle] 꺼진 빌드: 후보 문구 0/${markers.length}개`);
  }
}
