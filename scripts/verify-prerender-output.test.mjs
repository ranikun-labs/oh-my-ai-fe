import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  APPROVED_PAGES,
  PRODUCT_TITLE,
  verifyPrerenderOutput,
} from './verify-prerender-output.mjs';

// 정상 fixture를 만든 뒤 한 가지씩 깨서 검사가 실패하는지 확인한다(반례 테스트).
function page({ title = PRODUCT_TITLE, lang = 'ko', marker = true, extra = '', path = '/' } = {}) {
  return `<!doctype html><html lang="${lang}"><head><title>${title}</title></head><body><div id="root"${marker ? ' data-render-mode="prerender"' : ''} data-render-path="${path}">${extra}</div></body></html>`;
}

function makeFixture(mutate = () => {}) {
  const root = mkdtempSync(join(tmpdir(), 'verify-prerender-'));
  const dist = join(root, 'dist');
  for (const { outFile } of APPROVED_PAGES) {
    mkdirSync(join(dist, outFile, '..'), { recursive: true });
    writeFileSync(
      join(dist, outFile),
      page({ path: APPROVED_PAGES.find((p) => p.outFile === outFile).path }),
    );
  }
  writeFileSync(join(dist, 'assets.js'), 'console.log("product");');
  mkdirSync(join(root, 'public'), { recursive: true });
  writeFileSync(join(root, 'public', '_redirects'), '/* /index.html 200\n');
  const state = {
    root,
    manifest: APPROVED_PAGES.map((p) => ({ ...p, locale: 'ko' })),
    redirectsText: '/* /index.html 200\n',
  };
  mutate({ root, dist, state });
  return { state, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function run(mutate) {
  const { state, cleanup } = makeFixture(mutate);
  try {
    return verifyPrerenderOutput(state);
  } finally {
    cleanup();
  }
}

describe('prerender output verifier', () => {
  it('passes a correct approved-page build', () => {
    expect(run(() => {})).toEqual([]);
  });

  it('fails when a Starter string is injected into any output file', () => {
    const errors = run(({ dist }) => {
      writeFileSync(join(dist, 'assets.js'), 'const t = "React Product Foundation";');
    });
    expect(errors.some((e) => e.includes('starter text "React Product Foundation"'))).toBe(true);
  });

  it('fails when an approved page is missing', () => {
    const errors = run(({ dist }) => {
      rmSyncFile(join(dist, 'beta', 'index.html'));
    });
    expect(errors).toContain('missing approved page: beta/index.html');
  });

  it('fails on an extra HTML file, such as a leftover build', () => {
    const errors = run(({ dist }) => {
      mkdirSync(join(dist, 'ko'), { recursive: true });
      writeFileSync(join(dist, 'ko', 'index.html'), page());
    });
    expect(errors).toContain('unexpected html file (stale build or leak): ko/index.html');
  });

  it('fails on a wrong product title or language', () => {
    const errors = run(({ dist }) => {
      writeFileSync(
        join(dist, 'index.html'),
        page({ title: 'React Product Foundation', lang: 'en' }),
      );
    });
    expect(errors).toContain('wrong lang in index.html');
    expect(errors).toContain('wrong product title in index.html');
  });

  it('fails when the manifest includes a non-approved path such as /ko', () => {
    const errors = run(({ state }) => {
      state.manifest = [...state.manifest, { path: '/ko', outFile: 'ko/index.html', locale: 'ko' }];
    });
    expect(errors).toContain('manifest does not match the approved page list');
  });

  it('fails when a page records a different render path than its own (fallback shell case)', () => {
    const errors = run(({ dist }) => {
      writeFileSync(join(dist, 'beta', 'index.html'), page({ path: '/' }));
    });
    expect(errors).toContain('render path does not match /beta in beta/index.html');
  });

  it('fails when the SPA fallback rule is missing', () => {
    const errors = run(({ state }) => {
      state.redirectsText = '';
    });
    expect(errors.some((e) => e.includes('SPA fallback'))).toBe(true);
  });
});

function rmSyncFile(path) {
  rmSync(path, { force: true });
}
