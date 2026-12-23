import { maskLoginId, readMaskedEmail } from '@/lib/devai-auth/account-label';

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

  it.each(['', 'abc', 'a'.repeat(33), 'user@example.test', 'ab cd', '합성아이디'])(
    'shows nothing for a value outside the id rule: %s',
    (loginId) => {
      expect(maskLoginId(loginId)).toBeNull();
    },
  );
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
