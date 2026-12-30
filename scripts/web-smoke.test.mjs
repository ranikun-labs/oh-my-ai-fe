import { describe, expect, it } from 'vitest';

import {
  EXACT_HEADERS,
  SMOKE_PATHS,
  contentTypeProblem,
  extractAssets,
  headerProblems,
  runSmoke,
  sameAssets,
} from './web-smoke.mjs';

const BASE = 'https://example.invalid';
const INDEX = [
  '<!doctype html><html><head>',
  '<link rel="stylesheet" href="/assets/index-A1.css">',
  '<link rel="modulepreload" href="/assets/vendor-B2.js">',
  '</head><body><script type="module" src="/assets/index-C3.js"></script></body></html>',
].join('');
const DIST_ASSETS = ['/assets/index-A1.css', '/assets/index-C3.js', '/assets/vendor-B2.js'];

const goodHeaders = () =>
  new Headers({
    ...EXACT_HEADERS,
    'permissions-policy': 'camera=()',
    'content-type': 'text/html; charset=utf-8',
  });

// 경로별 응답을 흉내 낸다. overrides로 특정 경로만 바꾼다.
function fakeFetch(overrides = {}) {
  const calls = [];
  const impl = async (url) => {
    const route = url.replace(BASE, '');
    calls.push(route);
    if (overrides[route]) return overrides[route]();
    if (route.startsWith('/assets/')) {
      const type = route.endsWith('.css') ? 'text/css' : 'text/javascript';
      return new Response('', { status: 200, headers: { 'content-type': type } });
    }
    return new Response(INDEX, { status: 200, headers: goodHeaders() });
  };
  return { impl, calls };
}

describe('자산 경로 읽기와 비교', () => {
  it('index.html에서 /assets 경로만 모아 정렬한다', () => {
    expect(extractAssets(INDEX)).toEqual([...DIST_ASSETS].sort());
    expect(extractAssets('<a href="/privacy">x</a>')).toEqual([]);
  });

  it('공개 자산과 dist 자산이 같은지 본다', () => {
    expect(sameAssets(extractAssets(INDEX), [...DIST_ASSETS].sort())).toBe(true);
    expect(sameAssets(['/assets/old.js'], ['/assets/new.js'])).toBe(false);
    expect(sameAssets([], [])).toBe(true);
  });
});

describe('Content-Type과 보안 헤더', () => {
  it('js는 text/javascript, css는 text/css, 글꼴은 font/*를 요구한다', () => {
    expect(contentTypeProblem('/assets/a.js', 'text/javascript; charset=utf-8')).toBeNull();
    expect(contentTypeProblem('/assets/a.js', 'text/html')).toBe('js-content-type');
    expect(contentTypeProblem('/assets/a.css', 'text/css')).toBeNull();
    expect(contentTypeProblem('/assets/a.css', 'text/html')).toBe('css-content-type');
    expect(contentTypeProblem('/assets/f.woff2', 'font/woff2')).toBeNull();
    expect(contentTypeProblem('/assets/f.woff2', 'text/html')).toBe('font-content-type');
    expect(contentTypeProblem('/assets/x.png', 'text/html')).toBeNull();
  });

  it('보안 헤더 4개가 모두 맞으면 문제가 없고, 하나라도 다르면 이름만 알린다', () => {
    expect(headerProblems(goodHeaders())).toEqual([]);
    const bad = goodHeaders();
    bad.set('x-frame-options', 'SAMEORIGIN');
    bad.delete('permissions-policy');
    expect(headerProblems(bad)).toEqual(['header:x-frame-options', 'header:permissions-policy']);
    expect(headerProblems(bad).join(' ')).not.toContain('SAMEORIGIN');
  });
});

describe('runSmoke', () => {
  const noSleep = async () => {};

  it('모든 경로와 자산이 맞으면 한 번에 통과한다', async () => {
    const { impl, calls } = fakeFetch();
    const result = await runSmoke({
      base: BASE,
      distAssets: [...DIST_ASSETS].sort(),
      fetchImpl: impl,
      sleep: noSleep,
    });
    expect(result).toEqual({ ok: true, problems: [], attempts: 1 });
    for (const route of SMOKE_PATHS) expect(calls).toContain(route);
  });

  it('공개 자산이 dist와 다르면 실패한다(배포 전 버전 불일치 감지)', async () => {
    const { impl } = fakeFetch();
    const result = await runSmoke({
      base: BASE,
      distAssets: ['/assets/other-Z9.js'],
      fetchImpl: impl,
      sleep: noSleep,
      attempts: 1,
    });
    expect(result.ok).toBe(false);
    expect(result.problems).toContain('assets:differ-from-dist');
  });

  it('되돌리기 모드는 dist 비교를 빼고 나머지는 그대로 본다', async () => {
    const { impl } = fakeFetch();
    const result = await runSmoke({
      base: BASE,
      rollback: true,
      fetchImpl: impl,
      sleep: noSleep,
      attempts: 1,
    });
    expect(result).toEqual({ ok: true, problems: [], attempts: 1 });
  });

  it('경로가 200이 아니면 실패 이름에 경로가 남는다', async () => {
    const { impl } = fakeFetch({
      '/connect': () => new Response('', { status: 404, headers: goodHeaders() }),
    });
    const result = await runSmoke({
      base: BASE,
      distAssets: [...DIST_ASSETS].sort(),
      fetchImpl: impl,
      sleep: noSleep,
      attempts: 1,
    });
    expect(result.problems).toContain('status:/connect:404');
  });

  it('자산이 HTML로 오면 Content-Type 문제로 실패한다', async () => {
    const { impl } = fakeFetch({
      '/assets/index-C3.js': () =>
        new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    });
    const result = await runSmoke({
      base: BASE,
      distAssets: [...DIST_ASSETS].sort(),
      fetchImpl: impl,
      sleep: noSleep,
      attempts: 1,
    });
    expect(result.problems).toContain('js-content-type:/assets/index-C3.js');
  });

  it('전파 지연은 상한까지만 다시 보고, 상한을 넘기면 실패한다', async () => {
    let sleeps = 0;
    const { impl } = fakeFetch({
      '/privacy': () => new Response('', { status: 503, headers: goodHeaders() }),
    });
    const result = await runSmoke({
      base: BASE,
      distAssets: [...DIST_ASSETS].sort(),
      fetchImpl: impl,
      sleep: async () => {
        sleeps += 1;
      },
      attempts: 3,
      delayMs: 0,
    });
    expect(result.ok).toBe(false);
    expect(result.attempts).toBe(3);
    expect(sleeps).toBe(2);
  });

  it('한 번 실패한 뒤 맞으면 통과한다', async () => {
    let calls = 0;
    const { impl } = fakeFetch({
      '/beta': () => {
        calls += 1;
        return calls === 1
          ? new Response('', { status: 502, headers: goodHeaders() })
          : new Response(INDEX, { status: 200, headers: goodHeaders() });
      },
    });
    const result = await runSmoke({
      base: BASE,
      distAssets: [...DIST_ASSETS].sort(),
      fetchImpl: impl,
      sleep: noSleep,
      attempts: 3,
    });
    expect(result).toEqual({ ok: true, problems: [], attempts: 2 });
  });
});
