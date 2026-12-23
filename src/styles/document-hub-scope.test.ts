import { describe, expect, it } from 'vitest';

import hubCss from '@/styles/document-hub.css?raw';

// 문서 허브 스타일이 다른 화면으로 새지 않고, 새 색을 만들지 않는지 규칙 텍스트로 확인한다.
const css = hubCss.replace(/\/\*[\s\S]*?\*\//g, '');

describe('document-hub.css scope', () => {
  it('puts every rule under .document-hub', () => {
    const selectors = Array.from(css.matchAll(/([^{}]+)\{/g))
      .map((match) => match[1].trim())
      .filter((selector) => !selector.startsWith('@'))
      .flatMap((selector) => selector.split(/,(?![^(]*\))/).map((part) => part.trim()));
    expect(selectors.length).toBeGreaterThan(30);
    // 공용 머리글과 본문 틀은 문서 허브가 그 안에 있을 때만 넓힌다.
    const scoped = /^(\.document-hub(?![\w-])|\.beta-landing:has\(\.document-hub(?![\w-]))/;
    expect(selectors.filter((part) => !scoped.test(part))).toEqual([]);
  });

  it('uses only existing color tokens and loads nothing', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsl|oklch|url\(|@import|@font-face/i);
  });
});
