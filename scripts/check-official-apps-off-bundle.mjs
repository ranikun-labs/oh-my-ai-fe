// 앱 고르기 문구(src/constants/official-apps-copy.ts)가 꺼진 빌드에 남지 않았는지 확인한다(RPL-605).
// 사용: node scripts/check-official-apps-off-bundle.mjs <dist 폴더>
// VITE_DEVAI_OFFICIAL_APPS_ENABLED가 정확히 'true'인 빌드는 문구가 모두 있어야 통과한다. 문구를 뽑는 방법은 문서 허브 검사와 같다.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { candidateLiterals, findCandidates } from './check-hub-off-bundle.mjs';

const SOURCE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/constants/official-apps-copy.ts',
);
const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/check-official-apps-off-bundle.mjs <dist>');
  process.exit(2);
}
const on = process.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true';
const markers = candidateLiterals(readFileSync(SOURCE, 'utf8'));
const found = findCandidates(dir, markers);
const label = `[official-apps-bundle] ${on ? '켠' : '꺼진'} 빌드: 앱 고르기 문구 ${found.length}/${markers.length}개`;
if (markers.length === 0 || found.length !== (on ? markers.length : 0)) {
  console.error(`${label} (${on ? '모두 있어야' : '하나도 없어야'} 합니다)`);
  process.exit(1);
}
console.log(label);
