import {
  acceptFailureCopy,
  acceptedView,
  createDisconnectFlow,
  disconnectView,
} from '@/lib/beta-api/screens';

describe('accept screens', () => {
  it('shows preparing when the Identity signup URL is null', () => {
    expect(acceptedView(null)).toEqual({ kind: 'preparing' });
    expect(acceptedView('https://auth.example.test/signup')).toEqual({
      kind: 'go',
      href: 'https://auth.example.test/signup',
    });
  });

  it('gives a copy per status code and never mentions an already-used state', () => {
    for (const status of [400, 403, 404, 405, 413, 415, 499]) {
      expect(acceptFailureCopy(status)).not.toMatch(/이미|사용됨|사용된/);
    }
    expect(acceptFailureCopy(404)).not.toBe(acceptFailureCopy(400));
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
