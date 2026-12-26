// 문서 허브 스위치가 꺼진 빌드 산출물에 공개 전 후보 문구가 하나도 없는지 확인한다(RPL-633).
// 사용: node scripts/check-hub-off-bundle.mjs <dist 폴더> [--expect-candidates]
//   기본: 후보 문구가 하나라도 있으면 실패한다(꺼진 운영 빌드).
//   --expect-candidates: 모두 있어야 통과한다(켠 시험용 빌드).
// 표식은 후보 문구마다 고유한 한 구절이다. 문구를 고치면 여기도 함께 고친다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const CANDIDATE_MARKERS = [
  '글 기능으로 저장하는 글의 제목과 본문',
  '글도 AWS 서울 지역(ap-northeast-2)',
  '글(제목·본문·카테고리), 서버 기록',
  '글 기능에서는 글 제목',
  '요청한 글을 웹에서 관리하고',
  '연결한 AI가 저장된 글을 읽으면',
  '요청한 글을 찾고 읽고 새로 만들 수 있게',
  '연결을 끊어도 계정과 저장된 글은 남습니다',
  '연결한 AI가 그 방법으로 글을 찾고',
  '연결한 AI가 저장된 글을 찾아 읽거나',
  'Dev AI는 방법을 안내하고 글을 저장해요',
  '연결을 끊어도 저장된 글은 지워지지 않아요',
  '문서 허브 호출 횟수 기록',
  '탈퇴가 처리되면 글, 카테고리',
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else if (/\.(js|html|css)$/.test(name)) yield full;
  }
}

export function findMarkers(distDir) {
  const text = [...files(distDir)].map((file) => readFileSync(file, 'utf8')).join('\n');
  return CANDIDATE_MARKERS.filter((marker) => text.includes(marker));
}

// 직접 실행될 때만 검사한다(시험 파일이 이 모듈을 가져와도 부작용이 없도록).
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const dir = process.argv[2];
  const expect = process.argv.includes('--expect-candidates');
  if (!dir) {
    console.error('usage: node scripts/check-hub-off-bundle.mjs <dist> [--expect-candidates]');
    process.exit(2);
  }
  const found = findMarkers(dir);
  if (expect) {
    const missing = CANDIDATE_MARKERS.filter((m) => !found.includes(m));
    if (missing.length > 0) {
      console.error(`[hub-bundle] 켠 빌드에 후보 문구가 없습니다: ${missing.length}개`);
      process.exit(1);
    }
    console.log(
      `[hub-bundle] 켠 빌드: 후보 문구 ${found.length}/${CANDIDATE_MARKERS.length}개 확인`,
    );
  } else {
    if (found.length > 0) {
      console.error(`[hub-bundle] 꺼진 빌드에 미공개 후보 문구가 ${found.length}개 있습니다.`);
      process.exit(1);
    }
    console.log(`[hub-bundle] 꺼진 빌드: 후보 문구 0/${CANDIDATE_MARKERS.length}개`);
  }
}
