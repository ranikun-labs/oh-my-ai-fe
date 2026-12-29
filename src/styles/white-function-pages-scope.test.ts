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

  // 선택자가 정확히 같은 규칙의 내용. 규칙이 없으면 실패한다.
  const rule = (selector: string) => {
    const bodies = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      .filter((match) => match[1].trim().replace(/\s+/g, ' ') === selector)
      .map((match) => match[2]);
    expect(bodies, selector).not.toHaveLength(0);
    return bodies.join('\n');
  };

  it('draws no box around the latest card, the write sheet and the empty state', () => {
    const latest = rule('.document-hub .dh-lead');
    expect(latest).toMatch(/border-block:\s*1px solid var\(--beta-line\)/);
    for (const body of [
      latest,
      rule('.document-hub .dh-empty'),
      rule('.document-hub .dh-sheet'),
      rule('.document-hub .dh-editor[data-first] .dh-sheet'),
    ])
      expect(body).not.toMatch(/background|border(-inline|-left|-right|-radius)?:/);
  });

  it('separates the list, usage, reading and writing areas with the existing line color', () => {
    const line = /border-(top|right|bottom):\s*1px solid var\(--beta-line\)/;
    for (const selector of [
      ".document-hub:not([data-columns='1']) > .dh-main",
      '.document-hub .dh-side > .dh-usage',
      '.document-hub .dh-doc > .beta-h2 + .dh-sub',
      '.document-hub .dh-help',
      '.document-hub #dh-preview',
    ])
      expect(rule(selector)).toMatch(line);
  });

  it('draws the line under the shared header only while the document hub is on screen', () => {
    expect(css).toMatch(
      /@media \(min-width: 56\.25em\)\s*\{\s*\.beta-landing:has\(\.document-hub\) > header\s*\{\s*border-bottom:\s*1px solid var\(--beta-line\);/,
    );
    expect(strip(betaCss)).not.toMatch(/>\s*header\s*\{/);
  });

  it('underlines the title field with the input line color (3:1 on white), not the decorative line', () => {
    expect(rule('.document-hub .dh-title-box')).toMatch(
      /border-bottom:\s*1px solid var\(--beta-input-line\)/,
    );
    expect(rule('.document-hub .dh-title-box')).not.toMatch(
      /border-bottom:\s*1px solid var\(--beta-line\)/,
    );
  });

  it('keeps the green focus line on the title field', () => {
    expect(rule('.document-hub .dh-title-box:focus-visible')).toMatch(
      /border-bottom-color:\s*var\(--beta-accent\)/,
    );
  });

  it('sets only the chosen row in a heavier weight', () => {
    expect(rule('.document-hub .dh-categories a')).toMatch(/font-weight:\s*500/);
    expect(rule('.document-hub .dh-categories a[aria-current]')).toMatch(/font-weight:\s*600/);
    expect(rule('.document-hub .dh-list strong')).toMatch(/font-weight:\s*500/);
    expect(rule('.document-hub .dh-list a[aria-current] strong')).toMatch(/font-weight:\s*600/);
  });
});
