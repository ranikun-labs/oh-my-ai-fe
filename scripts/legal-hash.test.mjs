import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  HASH_FORMAT,
  LEGAL_EXCLUDED,
  LEGAL_FILES,
  legalHash,
  readLegalFiles,
} from './legal-hash.mjs';
import { LEGAL_SCOPE_ENTRIES, reachableSrcFiles } from './legal-scope.mjs';

const ROOT = path.resolve('.');
const fixture = () => Object.fromEntries(LEGAL_FILES.map((name) => [name, `본문 ${name}\n`]));

describe('법률 문구 지문 (RPL-647)', () => {
  it('문구가 한 글자 바뀌면 해시가 바뀐다', () => {
    const base = fixture();
    const changed = {
      ...base,
      'src/constants/terms.ts': base['src/constants/terms.ts'].replace('본문', '본뭄'),
    };
    expect(legalHash(changed)).not.toBe(legalHash(base));
  });

  it('화면 파일의 문구가 바뀌어도 해시가 바뀐다', () => {
    const base = fixture();
    const screen = 'src/components/beta/LegalDocumentView.tsx';
    const changed = { ...base, [screen]: base[screen] + '새 조항' };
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

  it('법률 화면 진입 파일과 그 화면이 쓰는 파일(표시 파일 포함)이 모두 대상이다', () => {
    for (const screen of [
      'src/pages/beta/TermsPage.tsx',
      'src/pages/beta/PrivacyPolicyPage.tsx',
      'src/components/beta/LegalDocumentView.tsx',
      'src/components/beta/SignupNotice.tsx',
      'src/components/beta/PublicNotice.tsx',
      'src/components/beta/TermsChangedNotice.tsx',
    ]) {
      expect(LEGAL_FILES, screen).toContain(screen);
    }
  });

  it('법률 화면이 import로 닿는 src 파일은 모두 목록에 있거나 이유 있는 제외 목록에 있다', () => {
    const reached = reachableSrcFiles(ROOT, LEGAL_SCOPE_ENTRIES);
    expect(reached.length).toBeGreaterThan(0);
    const missing = reached.filter(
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

// 새 게시 문서(src/legal/*.json, 버전 파일 src/constants/legal-versions/*.ts)는 목록이나 제외 근거 중 하나에 반드시 있어야 한다(RPL-393).
describe('게시 문서 파일은 자동으로 목록에 잡힌다(RPL-393)', () => {
  const listed = (dir, pattern) =>
    readdirSync(path.join(ROOT, dir))
      .filter((name) => pattern.test(name))
      .map((name) => dir + '/' + name);
  const docs = [
    ...listed('src/legal', /\.json$/),
    ...listed('src/constants/legal-versions', /^(?!.*\.test\.ts$).*\.ts$/),
  ];

  it('게시 문서 파일이 하나 이상 있다', () => {
    expect(docs.length).toBeGreaterThan(0);
  });
  it('모든 게시 문서 파일은 목록에 있거나 이유 있는 제외 목록에 있다', () => {
    const missing = docs.filter((file) => !LEGAL_FILES.includes(file) && !(file in LEGAL_EXCLUDED));
    expect(missing).toEqual([]);
  });
});

describe('법률 범위 따라가기 (RPL-647)', () => {
  let dir = null;
  afterEach(() => {
    if (dir !== null) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  // 임시 저장소를 node_modules/.cache 밑에 만든다(저장소 파일은 건드리지 않는다).
  const makeRepo = (files) => {
    mkdirSync(path.join(ROOT, 'node_modules', '.cache'), { recursive: true });
    dir = mkdtempSync(path.join(ROOT, 'node_modules', '.cache', 'legal-scope-'));
    for (const [name, text] of Object.entries(files)) {
      const p = path.join(dir, name);
      mkdirSync(path.dirname(p), { recursive: true });
      writeFileSync(p, text);
    }
    return dir;
  };

  it('정적 import, 다시 내보내기, 동적 import, json 가져오기를 모두 따라간다', () => {
    const root = makeRepo({
      'src/entry.tsx': [
        "import a from './a';",
        "export { b } from './b';",
        "const c = import('./c');",
        "import data from './d.json';",
      ].join('\n'),
      'src/a.ts': 'export default 1;',
      'src/b.ts': 'export const b = 1;',
      'src/c.ts': 'export {};',
      'src/d.json': '{}',
    });
    const got = reachableSrcFiles(root, ['src/entry.tsx']);
    expect(got).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.json', 'src/entry.tsx']);
  });

  it('저장소 안 import가 없는 파일이면 실패한다', () => {
    const root = makeRepo({
      'src/entry.tsx': "import x from './missing-file';",
    });
    expect(() => reachableSrcFiles(root, ['src/entry.tsx'])).toThrow(/missing-file/);
  });

  it('진입 파일이 없으면 실패한다', () => {
    const root = makeRepo({ 'src/other.ts': '' });
    expect(() => reachableSrcFiles(root, ['src/nope.tsx'])).toThrow(/nope/);
  });
});
