import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// 화면 시험용 빌드(pnpm build:e2e-mock)는 입력과 출력이 모두 정해진 임시 폴더다. 폴더를 인자로 받지 않아 시험 빌드가 dist에 섞이지 않는다.
const e2eMock = process.argv.includes('--e2e-mock');
const outDir = e2eMock ? 'node_modules/.cache/devai-e2e-mock' : 'dist';
const ssrDir = e2eMock ? 'node_modules/.cache/devai-e2e-mock-ssr' : 'dist-ssr';
const dist = join(root, outDir);
const ssrEntry = join(root, ssrDir, 'entry-server.js');
const snapshot = join(root, '.prerender-manifest.json');
const rootPlaceholder = '<div id="root"></div>';
const langPlaceholder = '<html lang="ko">';

async function main() {
  const template = readFileSync(join(dist, 'index.html'), 'utf8');
  if (!template.includes(rootPlaceholder) || !template.includes(langPlaceholder)) {
    throw new Error('Client template placeholders do not match the pre-render contract.');
  }
  const { render, PRERENDER_MANIFEST } = await import(ssrEntry);
  for (const { path, outFile, locale } of PRERENDER_MANIFEST) {
    // data-render-path: 이 HTML이 그린 경로. 같은 파일이 SPA 폴백으로도 쓰이므로 클라이언트가 이 값으로 hydrate 여부를 정한다.
    const markedRoot = `<div id="root" data-render-mode="prerender" data-render-path="${path}">${render(path)}</div>`;
    const html = template
      .replace(rootPlaceholder, markedRoot)
      .replace(langPlaceholder, `<html lang="${locale}">`);
    const output = join(dist, outFile);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, html, 'utf8');
    console.log(`[prerender] ${path} -> ${outDir}/${outFile}`);
  }
  // 목록 스냅샷은 운영 빌드 검증(verify-prerender-output.mjs)만 쓴다.
  if (!e2eMock) writeFileSync(snapshot, JSON.stringify(PRERENDER_MANIFEST, null, 2), 'utf8');
  rmSync(join(root, ssrDir), { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
