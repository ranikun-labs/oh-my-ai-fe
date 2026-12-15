import { normalizeRenderPath, shouldHydrate } from '@/prerender/shouldHydrate';

function rootWith(attrs: Record<string, string>): Element {
  const el = document.createElement('div');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

describe('normalizeRenderPath', () => {
  it.each([
    ['/', '/'],
    ['', '/'],
    ['/beta/', '/beta'],
    ['/beta//', '/beta'],
    ['/connect?x=1', '/connect'],
    ['/login#top', '/login'],
    ['/Beta', '/beta'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizeRenderPath(input)).toBe(expected);
  });
});

describe('shouldHydrate', () => {
  it('hydrates when the prerendered path matches the current path', () => {
    const root = rootWith({ 'data-render-mode': 'prerender', 'data-render-path': '/beta' });
    expect(shouldHydrate(root, '/beta')).toBe(true);
    expect(shouldHydrate(root, '/beta/')).toBe(true);
  });

  it('does not hydrate a different path served from the same shell (fallback case)', () => {
    const root = rootWith({ 'data-render-mode': 'prerender', 'data-render-path': '/' });
    expect(shouldHydrate(root, '/beta')).toBe(false);
    expect(shouldHydrate(root, '/ko')).toBe(false);
    expect(shouldHydrate(root, '/app/items')).toBe(false);
  });

  it('does not hydrate without the prerender marker or without a recorded path', () => {
    expect(shouldHydrate(rootWith({ 'data-render-path': '/' }), '/')).toBe(false);
    expect(shouldHydrate(rootWith({ 'data-render-mode': 'prerender' }), '/')).toBe(false);
  });

  it('does not hydrate a non-prerendered root', () => {
    expect(shouldHydrate(rootWith({}), '/')).toBe(false);
  });
});
