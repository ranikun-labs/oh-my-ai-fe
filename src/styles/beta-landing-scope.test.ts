import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// 정적 가드: beta-landing.css를 규칙 단위로 읽어 선택자·선언을 확인한다.
// jsdom은 외부 CSS 계산을 하지 않으므로 규칙 텍스트로 범위를 검사한다.
const css = readFileSync(resolve(__dirname, 'beta-landing.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

interface CssRule {
  selectors: string[];
  body: string;
}

function parseRules(source: string): CssRule[] {
  const rules: CssRule[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    rules.push({
      selectors: match[1].split(',').map((part) => part.trim()),
      body: match[2],
    });
  }
  return rules;
}

const rules = parseRules(css);

describe('beta-landing.css step list scope (M-01)', () => {
  it('keeps the numbered counter rules off the home .beta-steps list', () => {
    const counterRules = rules.filter((rule) =>
      /counter-(increment|reset)|counter\(/.test(rule.body),
    );
    const leaked = counterRules.filter((rule) =>
      rule.selectors.some((selector) => /\.beta-steps\b/.test(selector)),
    );
    expect(leaked.map((rule) => rule.selectors.join(', '))).toEqual([]);
  });

  it('scopes the numbered connect steps to the .connect-steps class', () => {
    const connectRules = rules.filter((rule) =>
      rule.selectors.some((selector) => /\.connect-steps\b/.test(selector)),
    );
    expect(connectRules.length).toBeGreaterThan(0);
  });
});

describe('beta-landing.css base reset scope (m-01)', () => {
  it('does not reset padding on paragraphs, so .beta-req and .beta-callout keep their padding', () => {
    const resetRules = rules.filter((rule) => rule.selectors.includes('.beta-landing p'));
    expect(resetRules.length).toBeGreaterThan(0);
    for (const rule of resetRules) {
      expect(rule.body).not.toMatch(/padding\s*:/);
    }
  });
});
