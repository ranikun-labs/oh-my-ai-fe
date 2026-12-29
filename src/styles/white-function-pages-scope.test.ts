import { describe, expect, it } from 'vitest';

import betaCss from '@/styles/beta-landing.css?raw';
import hubCss from '@/styles/document-hub.css?raw';

// 정적 가드(RPL-633, Owner 2026-12-29): 처음 화면(.dev-home)만 종이색 바탕을 쓰고 나머지 공개 화면은 흰 바탕이다.
// jsdom은 외부 CSS 계산을 하지 않으므로 규칙 텍스트로 확인한다.
const strip = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '');

describe('white background outside the home page', () => {
  it('turns the page background white on every .beta-landing that is not the home', () => {
    const css = strip(betaCss);
    expect(css).toMatch(
      /\.beta-landing:not\(\.dev-home\)\s*\{\s*--beta-bg:\s*var\(--beta-card\);\s*\}/,
    );
  });

  it('keeps the home page on the paper background token', () => {
    // 홈 전용 규칙이 --beta-bg를 바꾸지 않는다(어두운 홈은 .dark .dev-home에서만 바뀐다).
    const css = strip(betaCss);
    expect(css).toMatch(/\.beta-landing\s*\{[^}]*--beta-bg:\s*var\(--product-paper\)/);
    expect(css).not.toMatch(/\.dev-home\s*\{[^}]*--beta-bg/);
  });
});

describe('document hub placeholders and white-background dividers', () => {
  const css = strip(hubCss);

  it('gives the search box and every text field the secondary text color for placeholders', () => {
    expect(css).toMatch(/\.document-hub #dh-search::placeholder/);
    expect(css).toMatch(/\.document-hub input::placeholder/);
    expect(css).toMatch(/\.document-hub textarea::placeholder/);
  });

  it('adds the same line color to the state cards and the first-write card', () => {
    expect(css).toMatch(
      /\.document-hub \.dh-empty,\s*\.document-hub \.dh-sheet\s*\{\s*border:\s*1px solid var\(--beta-line\);\s*\}/,
    );
  });

  it('adds only the existing line color for the list divider and the latest card', () => {
    expect(css).toMatch(
      /\.document-hub:not\(\[data-columns='1'\]\) > \.dh-main\s*\{\s*border-right:\s*1px solid var\(--beta-line\);\s*\}/,
    );
    expect(css).toMatch(
      /\.document-hub \.dh-lead,\s*\.document-hub \.dh-loading-row\s*\{\s*border:\s*1px solid var\(--beta-line\);\s*\}/,
    );
  });
});
