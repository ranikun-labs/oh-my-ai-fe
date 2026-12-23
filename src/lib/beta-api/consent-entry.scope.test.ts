import { describe, expect, it, vi } from 'vitest';

import { isConsentEntry, parseConsentEntry } from '@/lib/beta-api/consent-entry';

// 인증 연결 켜짐 경로. 스위치 원본만 켠다(vi.mock은 파일 맨 위로 끌어올려진다).
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: true }));

const HASH = 'a'.repeat(64);
const q = (o: Record<string, string>) => '?' + new URLSearchParams(o).toString();
const good = { clientId: 'client_1-A', interactionUid: 'uid-123', bindingHash: HASH };

// 계약 §10.2 #116 G3·G5(미발효 Draft): /login은 선택 scope를 받는다. 통과·전달용이며 정규 형태만 허용한다.
describe('parseConsentEntry scope (G5, Draft)', () => {
  it('passes a canonical scope through unchanged', () => {
    const entry = { ...good, scope: 'docs:read search.run' };
    expect(parseConsentEntry(q(entry))).toEqual({ kind: 'ok', entry });
    expect(isConsentEntry(entry)).toBe(true);
  });

  it('requires scope when the auth flag is on (three values only is rejected)', () => {
    expect(parseConsentEntry(q(good))).toEqual({ kind: 'invalid' });
    expect(isConsentEntry(good)).toBe(false);
  });

  const badScopes: Array<[string, string]> = [
    ['empty', ''],
    ['leading space', ' a'],
    ['trailing space', 'a '],
    ['double space', 'a  b'],
    ['duplicate token', 'a a'],
    ['not sorted', 'b a'],
    ['uppercase sorts before lowercase violated', 'a B'],
    ['forbidden character', 'a/b'],
    ['non-ASCII', '읽기'],
    ['token over 64 chars', 'a'.repeat(65)],
    [
      'more than 16 tokens',
      Array.from({ length: 17 }, (_v, i) => `t${String(i).padStart(2, '0')}`).join(' '),
    ],
    ['over 256 bytes', Array.from({ length: 5 }, (_v, i) => `${i}${'a'.repeat(62)}`).join(' ')],
    ['tab separator', 'a\tb'],
  ];
  it.each(badScopes)('rejects scope: %s', (_n, scope) => {
    expect(parseConsentEntry(q({ ...good, scope }))).toEqual({ kind: 'invalid' });
  });

  it('rejects a duplicated scope parameter', () => {
    expect(parseConsentEntry(q({ ...good, scope: 'a' }) + '&scope=b')).toEqual({ kind: 'invalid' });
  });

  it('rejects a malformed scope in router state', () => {
    expect(isConsentEntry({ ...good, scope: 'b a' })).toBe(false);
  });

  it('accepts 16 tokens and 256 bytes exactly, rejects one more byte', () => {
    const sixteen = Array.from({ length: 16 }, (_v, i) => `t${String(i).padStart(2, '0')}`).join(
      ' ',
    );
    expect(parseConsentEntry(q({ ...good, scope: sixteen })).kind).toBe('ok');
    const tok = (n: string, len: number) => `${n}${'a'.repeat(len - 1)}`;
    const at256 = [tok('0', 64), tok('1', 64), tok('2', 64), tok('3', 61)].join(' ');
    const at257 = [tok('0', 64), tok('1', 64), tok('2', 64), tok('3', 62)].join(' ');
    expect(new TextEncoder().encode(at256).length).toBe(256);
    expect(parseConsentEntry(q({ ...good, scope: at256 })).kind).toBe('ok');
    expect(parseConsentEntry(q({ ...good, scope: at257 }))).toEqual({ kind: 'invalid' });
  });
});
