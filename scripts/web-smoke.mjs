// 공개 웹 배포 뒤 HTTP 확인(RPL-393, docs/deploy/cloudflare.md 9장). Node fetch만 쓴다.
// 확인하는 것: 경로 200, 보안 헤더 4개, 공개 index.html의 자산 경로가 방금 만든 dist와 같은지,
// JS·CSS·글꼴 Content-Type. 존재하지 않는 자산이 HTML 200으로 오는 한계는 막지 못한다(9·10장).
// 전파 지연을 위해 짧게 다시 본다. 되돌리기(--rollback) 때는 dist 비교를 뺀다.
// 출력은 경로와 판정만 낸다. 헤더 값과 토큰은 출력하지 않는다.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BASE = 'https://devai.ranikunlabs.com';
export const SMOKE_PATHS = [
  '/',
  '/beta',
  '/privacy',
  '/terms',
  '/connect',
  '/login',
  '/beta/signup',
  '/beta/verify-email',
  '/invite',
  '/oauth/consent',
  '/oauth/disconnect',
];
// 값까지 맞춰야 하는 보안 헤더 3개. Permissions-Policy는 있는지만 본다(값은 정책마다 다르다).
export const EXACT_HEADERS = {
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};
export const MAX_ATTEMPTS = 6;
export const RETRY_DELAY_MS = 10000;

// index.html에서 /assets/ 아래 경로(script src, link href)를 모은다. 정렬된 배열.
export function extractAssets(html) {
  const found = new Set();
  for (const match of String(html).matchAll(/(?:src|href)="(\/assets\/[^"#?]+)"/g)) {
    found.add(match[1]);
  }
  return [...found].sort();
}

export function sameAssets(publicAssets, distAssets) {
  return (
    publicAssets.length === distAssets.length &&
    publicAssets.every((asset, index) => asset === distAssets[index])
  );
}

// 자산 확장자별 Content-Type. 목록에 없는 확장자는 확인하지 않는다.
export function contentTypeProblem(assetPath, contentType) {
  const type = String(contentType ?? '').toLowerCase();
  if (assetPath.endsWith('.js')) {
    return /^(text\/javascript|application\/javascript)/.test(type) ? null : 'js-content-type';
  }
  if (assetPath.endsWith('.css')) {
    return /^text\/css/.test(type) ? null : 'css-content-type';
  }
  if (/\.(woff2?|ttf)$/.test(assetPath)) {
    return /^font\//.test(type) || /^application\/(font|octet)/.test(type)
      ? null
      : 'font-content-type';
  }
  return null;
}

// 보안 헤더 문제 이름만 돌려준다(값은 돌려주지 않는다).
export function headerProblems(headers) {
  const problems = [];
  for (const [name, expected] of Object.entries(EXACT_HEADERS)) {
    if (headers.get(name) !== expected) problems.push(`header:${name}`);
  }
  if (!headers.get('permissions-policy')) problems.push('header:permissions-policy');
  return problems;
}

// 한 번의 전체 확인. 문제 이름의 배열을 돌려준다(빈 배열이면 통과).
export async function checkOnce({ base, distAssets, rollback, fetchImpl }) {
  const problems = [];
  const fetchPage = async (route) => {
    const res = await fetchImpl(`${base}${route}`, { redirect: 'manual' });
    return res;
  };
  for (const route of SMOKE_PATHS) {
    const res = await fetchPage(route);
    if (res.status !== 200) problems.push(`status:${route}:${res.status}`);
    problems.push(...headerProblems(res.headers).map((p) => `${p}:${route}`));
  }
  const indexRes = await fetchPage('/');
  const html = indexRes.status === 200 ? await indexRes.text() : '';
  const publicAssets = extractAssets(html);
  if (publicAssets.length === 0) problems.push('assets:none-in-index');
  if (!rollback && distAssets && !sameAssets(publicAssets, distAssets)) {
    problems.push('assets:differ-from-dist');
  }
  for (const asset of publicAssets) {
    const res = await fetchImpl(`${base}${asset}`, { redirect: 'manual' });
    if (res.status !== 200) problems.push(`status:${asset}:${res.status}`);
    const typeProblem = contentTypeProblem(asset, res.headers.get('content-type'));
    if (typeProblem) problems.push(`${typeProblem}:${asset}`);
  }
  return problems;
}

// 짧은 재시도 상한을 두고 통과하면 멈춘다. 마지막 시도의 문제만 돌려준다.
export async function runSmoke({
  base = DEFAULT_BASE,
  distAssets = null,
  rollback = false,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  attempts = MAX_ATTEMPTS,
  delayMs = RETRY_DELAY_MS,
} = {}) {
  let problems = [];
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    problems = await checkOnce({ base, distAssets, rollback, fetchImpl });
    if (problems.length === 0) return { ok: true, problems: [], attempts: attempt };
    if (attempt < attempts) await sleep(delayMs);
  }
  return { ok: false, problems, attempts };
}

function readArgs(argv) {
  const args = { base: DEFAULT_BASE, dist: null, rollback: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base') args.base = argv[++i];
    else if (argv[i] === '--dist') args.dist = argv[++i];
    else if (argv[i] === '--rollback') args.rollback = true;
    else throw new Error(`알 수 없는 옵션: ${argv[i]}`);
  }
  return args;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = readArgs(process.argv.slice(2));
  let distAssets = null;
  if (!args.rollback) {
    if (!args.dist) {
      console.error('[web-smoke] --dist 가 필요합니다(되돌리기가 아니면).');
      process.exit(2);
    }
    distAssets = extractAssets(readFileSync(path.join(args.dist, 'index.html'), 'utf8'));
  }
  const result = await runSmoke({ base: args.base, distAssets, rollback: args.rollback });
  if (result.ok) {
    console.log(`[web-smoke] 통과: ${SMOKE_PATHS.length}개 경로, ${result.attempts}번째 확인`);
    process.exit(0);
  }
  console.error(`[web-smoke] 실패(${result.attempts}번 확인): ${result.problems.join(', ')}`);
  process.exit(1);
}
