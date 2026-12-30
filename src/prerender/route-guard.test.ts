import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { shouldHydrate } from '@/prerender/shouldHydrate';

// public/route-guard.js는 index.html에서 외부 파일로 실행된다(CSP script-src 'self'). 같은 소스를 jsdom에서 실행해 시험한다.
// vitest는 저장소 루트에서 실행된다.
const GUARD_SOURCE = readFileSync(join(process.cwd(), 'public', 'route-guard.js'), 'utf8');
const REVEAL_TIMEOUT_MS = 3000;

function mountStaticRoot(renderPath: string | null, marker = true): HTMLElement {
  const attrs = [
    marker ? 'data-render-mode="prerender"' : '',
    renderPath === null ? '' : `data-render-path="${renderPath}"`,
  ].join(' ');
  document.body.innerHTML = `<div id="root" ${attrs}><h1>Make more of AI.</h1></div>`;
  return document.getElementById('root')!;
}

function runGuardAt(pathname: string): void {
  window.history.replaceState({}, '', pathname);
  new Function(GUARD_SOURCE)();
}

describe('route-guard.js (RPL-633 직접 열기 시 홈 마크업 깜빡임 방지)', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('숨기는 경우: 정적 마크업의 경로와 현재 주소가 다르면 #root를 숨긴다', () => {
    const root = mountStaticRoot('/');
    runGuardAt('/documents/abc123');
    expect(root.style.visibility).toBe('hidden');
  });

  it.each([
    ['/guide', '/guide'],
    ['/guide', '/guide/'],
    ['/guide/', '/guide'],
    ['/connect', '/CONNECT'],
    ['/login', '/login?next=/x#top'],
  ])('숨기지 않는 경우: 정적 경로 %j와 주소 %j는 같은 경로로 본다', (renderPath, pathname) => {
    const root = mountStaticRoot(renderPath);
    runGuardAt(pathname);
    expect(root.style.visibility).toBe('');
  });

  it('주소가 바뀌어도 시간 제한(3초) 뒤에는 다시 보인다(JS가 실패해도 빈 화면이 남지 않는다)', () => {
    vi.useFakeTimers();
    const root = mountStaticRoot('/');
    runGuardAt('/terms');
    expect(root.style.visibility).toBe('hidden');
    vi.advanceTimersByTime(REVEAL_TIMEOUT_MS - 1);
    expect(root.style.visibility).toBe('hidden');
    vi.advanceTimersByTime(1);
    expect(root.style.visibility).toBe('');
  });

  it('head에서 실행돼도 #root가 나중에 삽입되면 삽입 직후 판정한다(그리기 전)', async () => {
    document.body.innerHTML = '';
    window.history.replaceState({}, '', '/documents');
    new Function(GUARD_SOURCE)();
    document.body.innerHTML =
      '<div id="root" data-render-mode="prerender" data-render-path="/"><h1>Make more of AI.</h1></div>';
    await Promise.resolve();
    expect(document.getElementById('root')!.style.visibility).toBe('hidden');
  });

  it('마커가 없는 #root(클라이언트 전용 셸)는 건드리지 않는다', () => {
    const root = mountStaticRoot('/', false);
    runGuardAt('/documents');
    expect(root.style.visibility).toBe('');
  });

  it('마커는 있고 경로 기록이 없으면 숨긴다(shouldHydrate가 false이므로 앱이 새로 그린다)', () => {
    const root = mountStaticRoot(null);
    runGuardAt('/documents');
    expect(root.style.visibility).toBe('hidden');
  });

  it.each([
    ['/', '/'],
    ['/', '/documents'],
    ['/guide', '/guide/'],
    ['/guide', '/beta'],
    ['/connect', '/connect?x=1'],
    ['/login', '/Login'],
    ['/terms', '/privacy'],
    ['/', '/oauth/consent'],
  ])('숨김 판정이 shouldHydrate와 같다: 정적 %j, 주소 %j', (renderPath, pathname) => {
    const root = mountStaticRoot(renderPath);
    const hydrates = shouldHydrate(root, pathname);
    runGuardAt(pathname);
    expect(root.style.visibility === 'hidden').toBe(!hydrates);
  });
});
