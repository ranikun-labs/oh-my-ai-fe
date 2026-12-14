import { SIGNUP_STATES } from '@/lib/beta-api/client';
import { createDisconnectFlow, disconnectView, signupStateView } from '@/lib/beta-api/screens';

describe('signup state screens', () => {
  it('keeps the five states distinct without merging any two', () => {
    const kinds = SIGNUP_STATES.map((s) => signupStateView(s, 'https://auth.example.test').kind);
    expect(new Set(kinds).size).toBe(5);
    expect(kinds).toEqual(['not_found', 'continue', 'wait', 'login', 'unknown']);
  });

  it('shows continue as preparing when the Identity URL is null', () => {
    expect(signupStateView('not_started', null)).toEqual({ kind: 'continue', href: null });
  });
});

describe('disconnect screens', () => {
  it('shows completed only when logical revocation is confirmed', () => {
    expect(disconnectView({ httpStatus: 200, logicalRevocationConfirmed: true })).toBe('completed');
    expect(disconnectView({ httpStatus: 200, logicalRevocationConfirmed: false })).toBe(
      'incomplete',
    );
  });

  it('shows in progress for 202 and incomplete for failures, timeouts and lost responses', () => {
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

  it('restarts from the entry with the same disconnectKey on retry', async () => {
    const entry = vi
      .fn()
      .mockResolvedValue({ httpStatus: null, logicalRevocationConfirmed: false });
    const run = createDisconnectFlow(entry);
    expect(await run('key-1')).toBe('incomplete');
    expect(await run('key-1')).toBe('incomplete');
    expect(entry.mock.calls).toEqual([['key-1'], ['key-1']]);
  });

  it('does not start the entry without a disconnectKey', async () => {
    const entry = vi.fn();
    expect(await createDisconnectFlow(entry)('')).toBe('incomplete');
    expect(entry).not.toHaveBeenCalled();
  });
});
