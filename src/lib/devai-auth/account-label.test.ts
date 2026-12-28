import { isSameAccount, maskLoginId, readMaskedEmail } from '@/lib/devai-auth/account-label';

describe('maskLoginId', () => {
  it.each([
    ['synthetic-user', 'synt****'],
    ['Synthetic01', 'synt****'],
    ['abcdefgh', 'abcd****'],
    ['abcdefg', 'ab****'],
    ['abcd', 'ab****'],
    [`abcd${'x'.repeat(28)}`, 'abcd****'],
  ])('%s -> %s', (loginId, shown) => {
    expect(maskLoginId(loginId)).toBe(shown);
  });

  it.each(['', 'abc', 'a'.repeat(33), 'user@example', 'a*@example.test', 'ab cd', '합성아이디'])(
    'shows nothing for a value outside the id rule: %s',
    (loginId) => {
      expect(maskLoginId(loginId)).toBeNull();
    },
  );
});

describe('maskLoginId: 이메일 로그인', () => {
  it.each([
    ['person@example.test', 'p***@example.test'],
    ['Person@Example.test', 'p***@example.test'],
    ['p@example.test', 'p***@example.test'],
  ])('%s -> %s, 서버가 가린 이메일과 같은 모양', (email, shown) => {
    expect(maskLoginId(email)).toBe(shown);
    expect(readMaskedEmail(maskLoginId(email))).toBe(shown);
  });
});

describe('readMaskedEmail', () => {
  it('keeps an email the server already masked', () => {
    expect(readMaskedEmail('s***@example.test')).toBe('s***@example.test');
  });

  it.each(['synthetic@example.test', '', 's***', undefined, null, 3])(
    'refuses anything else: %s',
    (value) => {
      expect(readMaskedEmail(value)).toBeNull();
    },
  );
});

describe('isSameAccount', () => {
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const token = (payload: unknown, tail = 'x') =>
    `${encode({ alg: 'none' })}.${encode(payload)}.${tail}`;

  it('compares only the account in two readable tokens', () => {
    expect(isSameAccount(token({ sub: 'a', jti: '1' }), token({ sub: 'a', jti: '22' }))).toBe(true);
    expect(isSameAccount(token({ sub: 'a' }), token({ sub: 'b' }))).toBe(false);
  });

  it('reads url-safe characters', () => {
    const subject = '?>?>?>~~~';
    expect(token({ sub: subject })).toMatch(/[-_]/);
    expect(isSameAccount(token({ sub: subject }), token({ sub: subject }, 'y'))).toBe(true);
  });

  it.each([
    'synthetic-access',
    'a.%%.c',
    token(null),
    token({}),
    token({ sub: '' }),
    token({ sub: 1 }),
  ])('treats an unreadable token as another account: %s', (unreadable) => {
    expect(isSameAccount(unreadable, unreadable)).toBe(false);
  });
});
