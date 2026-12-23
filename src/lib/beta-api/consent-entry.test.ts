// RPL-446: 인증 스위치가 켜졌으므로(2026-12-18) 이 파일의 기존 계약 시험(꺼짐 경로: 3개 값 진입·기존 보관소·준비 중 문구)을
// 꺼짐으로 고정한다. 켜짐 경로는 devai-auth-flow.enabled.test.tsx·consent-entry.scope.test.ts가 따로 시험한다.
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

import { describe, expect, it } from 'vitest';

import { isConsentEntry, parseConsentEntry } from '@/lib/beta-api/consent-entry';

// 모든 값은 합성 데이터다.
const HASH = 'a'.repeat(64);
const q = (o: Record<string, string>) => '?' + new URLSearchParams(o).toString();
const good = { clientId: 'client_1-A', interactionUid: 'uid-123', bindingHash: HASH };

describe('parseConsentEntry (G3)', () => {
  it('treats an empty query as a normal login entry', () => {
    expect(parseConsentEntry('')).toEqual({ kind: 'none' });
    expect(parseConsentEntry('?')).toEqual({ kind: 'none' });
  });

  it('accepts exactly the three valid values', () => {
    expect(parseConsentEntry(q(good))).toEqual({ kind: 'ok', entry: good });
  });

  const bad: Array<[string, string]> = [
    ['unknown name', q(good) + '&extra=1'],
    // 인증 연결이 꺼진 경로는 예전처럼 scope를 미지 이름으로 거부한다(켜짐 경로 시험은 consent-entry.scope.test.ts).
    ['scope (flag off)', q(good) + '&scope=read'],
    ['canonical multi-token scope (flag off)', q({ ...good, scope: 'docs:read search.run' })],
    ['inherited property name', q(good) + '&constructor=1'],
    ['duplicate name', q(good) + '&clientId=other'],
    ['missing name', q({ clientId: 'c', interactionUid: 'u' })],
    ['clientId with dot', q({ ...good, clientId: 'a.b' })],
    ['clientId too long', q({ ...good, clientId: 'a'.repeat(65) })],
    ['empty clientId', q({ ...good, clientId: '' })],
    ['interactionUid with space', q({ ...good, interactionUid: 'a b' })],
    ['interactionUid non-ASCII', q({ ...good, interactionUid: '가나' })],
    ['interactionUid too long', q({ ...good, interactionUid: 'a'.repeat(129) })],
    ['bindingHash uppercase', q({ ...good, bindingHash: 'A'.repeat(64) })],
    ['bindingHash short', q({ ...good, bindingHash: 'a'.repeat(63) })],
    [
      'query over 512 bytes',
      q({ ...good, interactionUid: 'a'.repeat(128) }) + '&' + 'x'.repeat(400),
    ],
  ];
  it.each(bad)('rejects %s', (_n, search) => {
    expect(parseConsentEntry(search)).toEqual({ kind: 'invalid' });
  });

  it('rejects when the 512 byte limit is crossed only by the whole query', () => {
    const search = q({
      clientId: 'a'.repeat(64),
      interactionUid: 'u'.repeat(128),
      bindingHash: HASH,
    });
    expect(new TextEncoder().encode(search.slice(1)).length).toBeLessThanOrEqual(512);
    expect(parseConsentEntry(search).kind).toBe('ok');
    expect(parseConsentEntry(search + '%20' + 'z'.repeat(400)).kind).toBe('invalid');
  });
});

// R1 m-02·M-01: 정확한 경계값. 다른 필드는 모두 유효한 상태에서 한 가지 조건만 어긋나게 한다.
describe('parseConsentEntry exact boundaries', () => {
  const bytes = (search: string) => new TextEncoder().encode(search).length;
  // 퍼센트 인코딩(%XX)으로 디코드 값은 그대로 두고 쿼리 바이트 수만 늘린다.
  function queryOfBytes(uidLength: number, encodedCount: number): string {
    const uid = Array.from({ length: uidLength }, (_v, i) => (i < encodedCount ? '%61' : 'a')).join(
      '',
    );
    return `clientId=${'c'.repeat(64)}&interactionUid=${uid}&bindingHash=${HASH}`;
  }

  it('accepts exactly 512 bytes and rejects 513 bytes with every field valid', () => {
    const at512 = queryOfBytes(128, 109);
    const at513 = queryOfBytes(127, 110);
    expect(bytes(at512)).toBe(512);
    expect(bytes(at513)).toBe(513);
    expect(parseConsentEntry('?' + at512).kind).toBe('ok');
    expect(parseConsentEntry('?' + at513)).toEqual({ kind: 'invalid' });
  });

  it('rejects DEL (0x7F) and accepts 0x7E in interactionUid', () => {
    expect(parseConsentEntry(q({ ...good, interactionUid: 'a\x7f' }))).toEqual({ kind: 'invalid' });
    expect(parseConsentEntry(q({ ...good, interactionUid: 'a~' })).kind).toBe('ok');
    expect(parseConsentEntry(q({ ...good, interactionUid: '!' })).kind).toBe('ok');
    expect(parseConsentEntry(q({ ...good, interactionUid: '\x20' }))).toEqual({ kind: 'invalid' });
  });

  // 값 끝에 줄바꿈류가 붙으면 전체 일치가 아니므로 거부한다.
  const tails = ['\n', '\r', '\r\n', '\u2028', '\u2029', '\u0085'];
  it.each(tails.map((t) => [JSON.stringify(t), t]))(
    'rejects a trailing %s in every field',
    (_n, t) => {
      expect(parseConsentEntry(q({ ...good, clientId: 'c1' + t }))).toEqual({ kind: 'invalid' });
      expect(parseConsentEntry(q({ ...good, interactionUid: 'u1' + t }))).toEqual({
        kind: 'invalid',
      });
      expect(parseConsentEntry(q({ ...good, bindingHash: HASH + t }))).toEqual({ kind: 'invalid' });
    },
  );

  it('isConsentEntry rejects trailing line terminators on raw values too', () => {
    for (const t of tails) {
      expect(isConsentEntry({ ...good, clientId: 'c1' + t })).toBe(false);
      expect(isConsentEntry({ ...good, bindingHash: HASH + t })).toBe(false);
    }
    expect(isConsentEntry(good)).toBe(true);
  });

  it.each(['toString', '__proto__', 'constructor', 'hasOwnProperty'])(
    'rejects inherited property name %s as a query name',
    (name) => {
      expect(parseConsentEntry(q(good) + `&${name}=1`)).toEqual({ kind: 'invalid' });
    },
  );
});
