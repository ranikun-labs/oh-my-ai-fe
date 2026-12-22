import { describe, expect, it } from 'vitest';

import homeCss from '@/styles/dev-home.css?raw';

// 홈 스타일이 다른 화면으로 새지 않는지 규칙 텍스트로 확인한다(jsdom은 외부 CSS를 계산하지 않는다).
const css = homeCss.replace(/\/\*[\s\S]*?\*\//g, '');

describe('dev-home.css scope', () => {
  it('puts every rule under .dev-home', () => {
    const selectors = Array.from(css.matchAll(/([^{}]+)\{/g))
      .map((match) => match[1].trim())
      .filter((selector) => !selector.startsWith('@'))
      .flatMap((selector) => selector.split(',').map((part) => part.trim()));
    expect(selectors.length).toBeGreaterThan(50);
    const leaked = selectors.filter((part) => !/^(\.dark )?\.dev-home(\s|$)/.test(part));
    expect(leaked).toEqual([]);
  });

  it('loads no external or embedded asset', () => {
    expect(css).not.toMatch(/url\(|@import|@font-face/);
  });
});
