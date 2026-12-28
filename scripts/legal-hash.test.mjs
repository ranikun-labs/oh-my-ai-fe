import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  HASH_FORMAT,
  LEGAL_EXCLUDED,
  LEGAL_FILES,
  legalHash,
  readLegalFiles,
} from './legal-hash.mjs';

const ROOT = path.resolve('.');
const fixture = () => Object.fromEntries(LEGAL_FILES.map((name) => [name, `본문 ${name}\n`]));

// 법률 화면 진입 파일. 여기서 import를 따라가 닿는 src/constants 파일을 전부 찾는다.
const ENTRIES = [
  'src/pages/beta/TermsPage.tsx',
  'src/pages/beta/PrivacyPolicyPage.tsx',
  'src/components/beta/LegalDocumentView.tsx',
  'src/components/beta/SignupNotice.tsx',
  'src/components/beta/PublicNotice.tsx',
  'src/components/beta/TermsChangedNotice.tsx',
];

function reachableConstants() {
  const seen = new Set();
  const reached = new Set();
  const resolveSpec = (from, spec) => {
    let base = null;
    if (spec.startsWith('@/')) base = path.join(ROOT, 'src', spec.slice(2));
    else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
    else return null;
    for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
      if (existsSync(base + ext)) return base + ext;
    }
    return null;
  };
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const rel = path.relative(ROOT, file);
    if (rel.startsWith(path.join('src', 'constants') + path.sep))
      reached.add(rel.split(path.sep).join('/'));
    const text = readFileSync(file, 'utf8');
    const re = /(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g;
    let m;
    while ((m = re.exec(text))) {
      const target = resolveSpec(file, m[1] ?? m[2]);
      if (target !== null && target.includes(`${path.sep}src${path.sep}`)) walk(target);
    }
  };
  for (const entry of ENTRIES) walk(path.join(ROOT, entry));
  return reached;
}

describe('법률 문구 지문 (RPL-647)', () => {
  it('문구가 한 글자 바뀌면 해시가 바뀐다', () => {
    const base = fixture();
    const changed = {
      ...base,
      'src/constants/terms.ts': base['src/constants/terms.ts'].replace('본문', '본뭄'),
    };
    expect(legalHash(changed)).not.toBe(legalHash(base));
  });

  it('같은 내용이면 객체 순서와 상관없이 같은 해시다', () => {
    const base = fixture();
    const reversed = Object.fromEntries(Object.entries(base).reverse());
    expect(legalHash(reversed)).toBe(legalHash(base));
  });

  it('글자를 파일 사이로 옮기면 해시가 바뀐다(경계 섞임 방지)', () => {
    const base = fixture();
    const a = 'src/constants/terms.ts';
    const b = 'src/constants/privacy-policy.ts';
    const moved = { ...base, [a]: base[a] + 'X', [b]: base[b].slice(0, -1) };
    expect(legalHash(moved)).not.toBe(legalHash(base));
  });

  it('법률 파일이 하나라도 없으면 계산하지 않고 실패한다', () => {
    const base = fixture();
    delete base['src/constants/signup-notice.ts'];
    expect(() => legalHash(base)).toThrow(/signup-notice/);
  });

  it('형식은 소문자 16진수 64자만 통과한다', () => {
    expect(HASH_FORMAT.test('ab'.repeat(32))).toBe(true);
    expect(HASH_FORMAT.test('AB'.repeat(32))).toBe(false);
    expect(HASH_FORMAT.test('ab'.repeat(31))).toBe(false);
    expect(HASH_FORMAT.test(`${'ab'.repeat(32)}\n`)).toBe(false);
  });

  it('법률 화면이 가져오는 src/constants 파일은 모두 목록에 있거나 이유 있는 제외 목록에 있다', () => {
    const reached = reachableConstants();
    expect(reached.size).toBeGreaterThan(0);
    const missing = [...reached].filter(
      (file) => !LEGAL_FILES.includes(file) && !(file in LEGAL_EXCLUDED),
    );
    expect(missing).toEqual([]);
  });

  it('제외 목록의 파일에는 이유가 적혀 있고 목록과 겹치지 않는다', () => {
    for (const [file, reason] of Object.entries(LEGAL_EXCLUDED)) {
      expect(LEGAL_FILES).not.toContain(file);
      expect(reason.length).toBeGreaterThan(0);
    }
  });

  it('목록의 파일은 모두 실제로 있다', () => {
    expect(() => readLegalFiles(ROOT)).not.toThrow();
  });
});
