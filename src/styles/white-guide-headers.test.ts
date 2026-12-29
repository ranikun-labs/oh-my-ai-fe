import { describe, expect, it } from 'vitest';

import betaCss from '@/styles/beta-landing.css?raw';
import guideAccentCss from '@/styles/guide-look-dark.css?raw';
import guideCss from '@/styles/guide-look.css?raw';
import tokensCss from '@/styles/product-tokens.css?raw';

// 정적 가드(RPL-633, Owner 2026-12-29): 사용 가이드와 AI 연결은 머리까지 흰 바탕이다.
// jsdom은 외부 CSS 계산을 하지 않으므로 규칙 텍스트와 토큰 값으로 확인한다.
const strip = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '');
const guide = strip(guideCss) + strip(guideAccentCss);
const tokens = strip(tokensCss) + strip(betaCss);

const rules = Array.from(guide.matchAll(/([^{}]+)\{([^{}]*)\}/g)).map((match) => ({
  selector: match[1].trim().replace(/\s+/g, ' '),
  body: match[2],
}));

/** 토큰의 첫 정의를 따라가 실제 색을 얻는다. 못 찾으면 실패한다. */
function color(name: string): string {
  const value = tokens.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
  if (!value) throw new Error(`토큰 없음: ${name}`);
  const next = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (next) return color(next);
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`색이 아님: ${name} ${value}`);
  return value;
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [light, dark] = [luminance(color(a)), luminance(color(b))].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('white headers on the guide and connect pages', () => {
  it('uses no dark surface and none of the colors made for it', () => {
    expect(guide).not.toMatch(/--product-on-dark|--product-dark-line/);
    for (const { selector, body } of rules) {
      expect(body, selector).not.toMatch(/(background|box-shadow)[^;]*--product-dark/);
      // 연두는 면에만 쓴다. 흰 바탕에서 글자·선·초점 색으로는 보이지 않는다.
      expect(body, selector).not.toMatch(
        /(^|[\s;])(color|outline|border)[\w-]*:[^;]*--product-lime/,
      );
    }
  });

  it('separates the header from the content with the existing line and paints nothing', () => {
    const top = rules.filter(({ selector }) => /\.look-top$/.test(selector));
    expect(top.length).toBeGreaterThan(0);
    expect(top.map(({ body }) => body).join('\n')).toMatch(
      /border-bottom:\s*1px solid var\(--beta-line\)/,
    );
    for (const { selector, body } of rules.filter((rule) =>
      /\.look-top|\.beta-toc/.test(rule.selector),
    ))
      expect(body, selector).not.toMatch(/background|(^|[\s;])color:|outline-color/);
  });

  it('paints no background on the page or its big sections', () => {
    // 화면 전체(.guide-look)와 큰 구역만 본다. 말풍선·복사 상자·단계 표시의 면은 남는다.
    const area =
      /\.(guide-look|look-connect|look-zone|look-now|look-next|beta-panel|beta-doc|beta-doc-body)$/;
    const areas = rules.filter(({ selector }) =>
      selector.split(',').some((part) => area.test(part.trim())),
    );
    expect(areas.length).toBeGreaterThan(0);
    for (const { selector, body } of areas)
      expect(body, selector).not.toMatch(/background|box-shadow|--beta-bg/);
  });

  it('separates the look-up sections with one line in the shared line color', () => {
    const zone = rules.filter(({ selector }) => /\.look-zone(,|$)/.test(selector));
    expect(zone).toHaveLength(1);
    expect(zone[0].selector).toBe('.guide-look .look-zone, .guide-look .look-zone + .beta-panel');
    expect(zone[0].body).toMatch(/border-top:\s*1px solid var\(--beta-line\)/);
    // 구역 안에서 선 색을 다시 정하면 다른 구역과 달라진다.
    expect(guide).not.toMatch(/--beta-line\s*:/);
  });

  it('puts no white bubble or badge straight on the white page', () => {
    const white = rules.filter(({ body }) => /background[^;]*--beta-card/.test(body));
    // 옅은 초록 복사 상자 안의 버튼만 흰색이다.
    expect(white.map(({ selector }) => selector)).toEqual(['.look-value .look-copy']);
  });

  it.each([
    ['--beta-strong', '--beta-card'],
    ['--beta-secondary', '--beta-card'],
    ['--beta-accent', '--beta-card'],
    ['--beta-accent-on', '--product-green'],
    ['--product-ink', '--product-lime'],
    ['--product-dark', '--product-lime'],
    ['--beta-accent', '--product-lime'],
    ['--beta-secondary', '--beta-violet-soft'],
    ['--beta-neutral-fg', '--beta-violet-soft'],
    ['--beta-accent', '--beta-violet-soft'],
  ])('keeps text %s on %s at 4.5:1 or more', (text, surface) => {
    expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['--beta-accent', '--beta-card'],
    ['--beta-accent', '--product-lime'],
    ['--beta-accent', '--beta-violet-soft'],
    ['--beta-input-line', '--beta-card'],
    ['--beta-input-line', '--beta-violet-soft'],
  ])('keeps focus rings and control lines %s on %s at 3:1 or more', (line, surface) => {
    expect(contrast(line, surface)).toBeGreaterThanOrEqual(3);
  });
});
