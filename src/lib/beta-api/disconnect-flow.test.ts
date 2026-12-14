import {
  DISCONNECT_STEPS,
  readDisconnectStored,
  readLogicalRevocation,
  REVOCATION_FIELD,
  runDisconnect,
  type DisconnectDeps,
} from '@/lib/beta-api/disconnect-flow';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    get length() {
      return map.size;
    },
  } as Storage;
}

function deps(overrides: Partial<DisconnectDeps> = {}): DisconnectDeps {
  return {
    storage: memoryStorage(),
    topNavigation: vi.fn().mockResolvedValue(undefined),
    core: vi.fn().mockResolvedValue({ nonce: 'n-1', interactionUid: 'u-1' }),
    lambda: vi.fn().mockResolvedValue({ httpStatus: 200, body: { anything: true } }),
    ...overrides,
  };
}

describe('disconnect step flow', () => {
  it('runs the four steps in order and stores each step for the session', async () => {
    const d = deps();
    const order: string[] = [];
    (d.topNavigation as ReturnType<typeof vi.fn>).mockImplementation(
      async () => void order.push('top'),
    );
    (d.core as ReturnType<typeof vi.fn>).mockImplementation(
      async () => (order.push('core'), { nonce: 'n', interactionUid: 'u' }),
    );
    (d.lambda as ReturnType<typeof vi.fn>).mockImplementation(
      async () => (order.push('lambda'), { httpStatus: 202, body: null }),
    );
    await runDisconnect(d, 'key-1');
    expect(order).toEqual(['top', 'core', 'lambda']);
    expect(readDisconnectStored(d.storage)).toEqual({ disconnectKey: 'key-1', step: 'lambda' });
    expect(DISCONNECT_STEPS).toEqual(['top_navigation', 'returned', 'core', 'lambda']);
  });

  it('never shows completed from a 200 response when the revocation field is not defined', async () => {
    expect(REVOCATION_FIELD).toBeNull();
    expect(await runDisconnect(deps(), 'key-1')).toBe('incomplete');
    expect(readLogicalRevocation({ logicalRevocationConfirmed: true })).toBe(false);
  });

  it('restarts from the top navigation with the same key and reuses no earlier handoff', async () => {
    const d = deps();
    await runDisconnect(d, 'key-1');
    await runDisconnect(d, 'key-1');
    expect(d.topNavigation).toHaveBeenCalledTimes(2);
    expect(d.topNavigation).toHaveBeenNthCalledWith(2, 'key-1');
    expect(d.core).toHaveBeenCalledTimes(2);
  });

  it('stops before the Lambda call when Core gives no handoff', async () => {
    const d = deps({ core: vi.fn().mockResolvedValue(null) });
    expect(await runDisconnect(d, 'key-1')).toBe('incomplete');
    expect(d.lambda).not.toHaveBeenCalled();
  });

  it('does nothing without a disconnectKey', async () => {
    const d = deps();
    expect(await runDisconnect(d, '')).toBe('incomplete');
    expect(d.topNavigation).not.toHaveBeenCalled();
  });
});
