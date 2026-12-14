import {
  acceptFailureCopy,
  acceptedView,
  disconnectView,
  INVITE_INVALID_COPY,
} from '@/lib/beta-api/screens';

describe('accept screens', () => {
  it('shows preparing when the Identity signup URL is null', () => {
    expect(acceptedView(null)).toEqual({ kind: 'preparing' });
  });

  it('goes to an https Identity URL only', () => {
    expect(acceptedView('https://auth.example.test/signup')).toEqual({
      kind: 'go',
      href: 'https://auth.example.test/signup',
    });
    expect(acceptedView('http://auth.example.test/signup')).toEqual({ kind: 'preparing' });
    expect(acceptedView('javascript:alert(1)')).toEqual({ kind: 'preparing' });
    expect(acceptedView('https://u@auth.example.test/')).toEqual({ kind: 'preparing' });
  });

  it('shows one invalid copy for every failure and never mentions an already-used state', () => {
    expect(acceptFailureCopy()).toBe(INVITE_INVALID_COPY);
    expect(INVITE_INVALID_COPY).not.toMatch(/이미|사용됨|사용된/);
  });
});

describe('disconnect screen mapping', () => {
  it('shows completed only when logical revocation is confirmed', () => {
    expect(disconnectView({ httpStatus: 200, logicalRevocationConfirmed: true })).toBe('completed');
    expect(disconnectView({ httpStatus: 200, logicalRevocationConfirmed: false })).toBe(
      'incomplete',
    );
  });

  it('shows in progress for 202 and incomplete for failures and lost responses', () => {
    expect(disconnectView({ httpStatus: 202, logicalRevocationConfirmed: false })).toBe(
      'in_progress',
    );
    expect(disconnectView({ httpStatus: 500, logicalRevocationConfirmed: false })).toBe(
      'incomplete',
    );
    expect(disconnectView({ httpStatus: null, logicalRevocationConfirmed: false })).toBe(
      'incomplete',
    );
  });
});
