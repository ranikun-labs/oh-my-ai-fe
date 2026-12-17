import { describe, expect, it } from 'vitest';

import { parseConsentEntry } from '@/lib/beta-api/consent-entry';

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
    ['scope (not yet in the contract)', q(good) + '&scope=read'],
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
