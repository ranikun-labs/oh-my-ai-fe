// 복구 공통 법률 확인(PR 128 보완 4). 수동 되돌리기와 자동 되돌리기가 이 스크립트 하나를 같이 쓴다.
// 사용: node scripts/web-release-legal-check.mjs <대상 전체 SHA>
// 출력: 한 줄 JSON {"match": "match|mismatch|unknown|server-404|server-503|server-timeout|server-format|server-error"}
// 서버 GET <HUB_API_ORIGIN>/api/v1/auth/dev-ai/legal/current 를 읽고, 대상 SHA의 원본 파일 바이트와 비교한다.
// 대상 SHA의 코드는 실행하지 않는다(git 객체만 읽는다). 해시·본문 값은 출력하지 않는다.
import { execFileSync } from 'node:child_process';
import {
  HUB_API_ORIGIN,
  LEGAL_CURRENT_PATH,
  isFullSha,
  legalDocPath,
  parseLegalCurrent,
  serverLegalDecision,
  webLegalFacts,
} from './web-release-policy.mjs';

const target = process.argv[2] ?? '';

async function fetchServer() {
  try {
    const res = await fetch(HUB_API_ORIGIN + LEGAL_CURRENT_PATH, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 200) return { status: 'http-' + res.status, server: null };
    let server = null;
    try {
      server = await res.json();
    } catch {
      server = null;
    }
    return { status: 'ok', server };
  } catch (error) {
    const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return { status: timeout ? 'timeout' : 'unreachable', server: null };
  }
}

function show(file) {
  if (!file) return null;
  try {
    return execFileSync('git', ['show', target + ':' + file], {
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 1 << 24,
    });
  } catch {
    return null;
  }
}

async function main() {
  if (!isFullSha(target)) {
    process.stdout.write(JSON.stringify({ match: 'unknown' }) + '\n');
    return;
  }
  const { status, server } = await fetchServer();
  const parsed = parseLegalCurrent(server);
  const termsPath = parsed ? legalDocPath('terms', parsed.terms.version) : null;
  const privacyPath = parsed ? legalDocPath('privacy', parsed.privacy.version) : null;
  // 대상 SHA 웹이 서버 버전을 가입 요청에 쓰는 모듈이 있는지 본다(Product src/lib/legal-current.ts).
  const moduleText = show('src/lib/legal-current.ts');
  const moduleOk =
    moduleText !== null &&
    moduleText.toString('utf8').includes('export function signupVersionsFrom');
  const web = webLegalFacts({
    server,
    termsBytes: show(termsPath),
    privacyBytes: show(privacyPath),
    moduleOk,
  });
  const match = serverLegalDecision({ status, server, web });
  process.stdout.write(JSON.stringify({ match }) + '\n');
}

await main();
