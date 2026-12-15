// 정적 출력 검증. 승인 공개 페이지 계약을 확인한다(고정 4경로 계약을 대체했다).
// 검사: 승인 목록과 manifest 일치, 승인 페이지 HTML 존재·lang·제목·prerender 표시, 예상 밖 HTML 없음,
// Starter 문구 0건(dist 전체 텍스트 파일), dist/_redirects의 SPA fallback 규칙이 정확히 일치, SSR 잔재 없음.
// 입력은 빌드 결과물(dist)이다. public/_redirects 원본이 아니라 빌드가 dist로 복사한 파일을 본다.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 승인 공개 페이지. src/prerender/manifest.ts의 PRERENDER_PAGES와 같아야 한다.
export const APPROVED_PAGES = [
  { path: '/', outFile: 'index.html' },
  { path: '/beta', outFile: 'beta/index.html' },
  { path: '/connect', outFile: 'connect/index.html' },
  { path: '/login', outFile: 'login/index.html' },
];
export const PRODUCT_TITLE = 'AI를 더 쉽게. 더 깊게. | oh-my-ai';
// Starter 템플릿 문구. dist 어디에도 있으면 안 된다.
export const STARTER_TERMS = [
  'React Product Foundation',
  'Starter App',
  'Sample Items',
  '예시 항목',
  'A minimal React product foundation',
  'A verifiable product foundation',
];
// dist/_redirects가 가져야 하는 규칙 전체. 앞뒤 공백과 빈 줄만 무시하고 나머지는 정확히 같아야 한다.
export const SPA_FALLBACK_RULES = ['/* /index.html 200'];

function normalizeRules(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

// NUL 바이트가 있으면 바이너리로 보고 Starter 문구 검사 대상에서 뺀다. 그 밖의 모든 파일은 확장자와 무관하게 검사한다.
function isTextBuffer(buffer) {
  return !buffer.includes(0);
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, base));
    else out.push(relative(base, full));
  }
  return out.sort();
}

// 검사 결과를 오류 목록으로 돌려준다(빈 배열이면 통과). 테스트가 반례 fixture로 직접 호출한다.
export function verifyPrerenderOutput({ root, manifest }) {
  const errors = [];
  const dist = join(root, 'dist');

  const manifestPairs = JSON.stringify(manifest.map(({ path, outFile }) => [path, outFile]));
  const approvedPairs = JSON.stringify(APPROVED_PAGES.map(({ path, outFile }) => [path, outFile]));
  if (manifestPairs !== approvedPairs)
    errors.push('manifest does not match the approved page list');

  if (!existsSync(dist)) return [...errors, 'dist directory is missing'];

  const htmlFiles = listFiles(dist).filter((f) => extname(f) === '.html');
  const expectedHtml = APPROVED_PAGES.map((p) => p.outFile).sort();
  for (const file of expectedHtml) {
    if (!htmlFiles.includes(file)) errors.push(`missing approved page: ${file}`);
  }
  for (const file of htmlFiles) {
    if (!expectedHtml.includes(file))
      errors.push(`unexpected html file (stale build or leak): ${file}`);
  }

  for (const { path, outFile } of APPROVED_PAGES) {
    const output = join(dist, outFile);
    if (!existsSync(output)) continue;
    const html = readFileSync(output, 'utf8');
    if (!html.includes('lang="ko"')) errors.push(`wrong lang in ${outFile}`);
    if (!html.includes('data-render-mode="prerender"'))
      errors.push(`missing prerender marker in ${outFile}`);
    if (!html.includes(`data-render-path="${path}"`))
      errors.push(`render path does not match ${path} in ${outFile}`);
    if (!html.includes(`<title>${PRODUCT_TITLE}</title>`))
      errors.push(`wrong product title in ${outFile}`);
  }

  for (const file of listFiles(dist)) {
    const buffer = readFileSync(join(dist, file));
    if (!isTextBuffer(buffer)) continue;
    const text = buffer.toString('utf8');
    for (const term of STARTER_TERMS) {
      if (text.includes(term)) errors.push(`starter text "${term}" found in ${file}`);
    }
  }

  const redirectsFile = join(dist, '_redirects');
  if (!existsSync(redirectsFile)) {
    errors.push('dist/_redirects is missing (SPA fallback is not deployed)');
  } else {
    const actual = normalizeRules(readFileSync(redirectsFile, 'utf8'));
    if (JSON.stringify(actual) !== JSON.stringify(SPA_FALLBACK_RULES)) {
      errors.push(
        `dist/_redirects must be exactly ${JSON.stringify(SPA_FALLBACK_RULES)}, got ${JSON.stringify(actual)}`,
      );
    }
  }
  if (existsSync(join(root, 'dist-ssr'))) errors.push('temporary SSR output was not removed');
  return errors;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const manifestPath = join(root, '.prerender-manifest.json');
  if (!existsSync(manifestPath)) {
    console.error('Pre-render manifest snapshot is missing.');
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const errors = verifyPrerenderOutput({ root, manifest });
  if (errors.length > 0) {
    for (const error of errors) console.error(`[verify-prerender-output] ${error}`);
    process.exit(1);
  }
  console.log(
    `[verify-prerender-output] ${APPROVED_PAGES.length} approved product pages verified.`,
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
