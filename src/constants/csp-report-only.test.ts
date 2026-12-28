import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

// 웹 헤더 파일(Workers Static Assets가 응답에 붙인다). 정책은 막지 않고 위반만 보는 Report-Only다.
const HEADERS = readFileSync(path.resolve(__dirname, '../../public/_headers'), 'utf8');
const LINE = /^\s*Content-Security-Policy-Report-Only:\s*(.+)$/m;
const policy = HEADERS.match(LINE)?.[1].trim() ?? '';
const directives = new Map(
  policy
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, ...values] = part.split(/\s+/);
      return [name, values] as const;
    }),
);

describe('웹 CSP Report-Only 헤더 (RPL-633)', () => {
  it('정책 줄이 하나 있고, 신고 주소를 넣지 않는다', () => {
    expect(HEADERS.match(/Content-Security-Policy-Report-Only:/g)).toHaveLength(1);
    expect(policy).not.toBe('');
    expect(policy).not.toMatch(/report-(uri|to)/);
  });

  it('API 주소는 코드의 승인 주소와 같다', () => {
    expect(directives.get('connect-src')).toEqual(["'self'", APPROVED_BETA_API_ORIGIN]);
  });

  it('외부 스크립트·프레임·객체를 허용하지 않고 eval도 허용하지 않는다', () => {
    expect(directives.get('script-src')).toEqual(["'self'"]);
    expect(directives.get('frame-src')).toEqual(["'none'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(policy).not.toContain('unsafe-eval');
  });

  it('인라인 스타일은 속성(style=)만 허용하고 style 요소는 허용하지 않는다', () => {
    expect(directives.get('style-src')).toEqual(["'self'"]);
    expect(directives.get('style-src-attr')).toEqual(["'unsafe-inline'"]);
  });

  it('기존 보안 헤더 값은 그대로다', () => {
    expect(HEADERS).toContain('  X-Frame-Options: DENY\n');
    expect(HEADERS).toContain('  Referrer-Policy: no-referrer\n');
    expect(HEADERS).toContain('  X-Content-Type-Options: nosniff\n');
    expect(HEADERS).toContain('  Permissions-Policy: camera=(), microphone=(), geolocation=()\n');
    expect(HEADERS).not.toMatch(/^\s*Content-Security-Policy:/m);
  });
});
