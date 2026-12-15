import {
  DISCONNECT_STEPS,
  readDisconnectStored,
  readLogicalRevocation,
  REVOCATION_FIELD,
  runDisconnect,
  type DisconnectDeps,
  type DisconnectPaths,
} from '@/lib/beta-api/disconnect-flow';

const PATHS: DisconnectPaths = { start: '/start', complete: '/complete' };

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
  it('runs the steps in order and keeps only the disconnectKey when the result is not completed (m-04)', async () => {
    const d = deps({ lambda: vi.fn().mockResolvedValue({ httpStatus: 202, body: null }) });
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
    expect(await runDisconnect(d, 'key-1', PATHS)).toBe('in_progress');
    expect(order).toEqual(['top', 'core', 'lambda']);
    // 미완료(진행 중)는 진행 단계만 처음으로 되돌리고 disconnectKey는 남긴다(m-04).
    expect(readDisconnectStored(d.storage)).toEqual({
      disconnectKey: 'key-1',
      step: 'top_navigation',
    });
    expect(DISCONNECT_STEPS).toEqual(['top_navigation', 'returned', 'core', 'lambda']);
  });

  it('never shows completed from a 200 response when the revocation field is not defined', async () => {
    expect(REVOCATION_FIELD).toBeNull();
    expect(await runDisconnect(deps(), 'key-1', PATHS)).toBe('incomplete');
    expect(readLogicalRevocation({ logicalRevocationConfirmed: true })).toBe(false);
  });

  it('does not run and writes nothing when a path is still null', async () => {
    const d = deps();
    expect(await runDisconnect(d, 'key-1', { start: null, complete: '/complete' })).toBe(
      'incomplete',
    );
    expect(await runDisconnect(d, 'key-1', { start: '/start', complete: null })).toBe('incomplete');
    expect(d.topNavigation).not.toHaveBeenCalled();
    expect(d.storage.length).toBe(0);
  });

  it('does not record returned before the top navigation resolves', async () => {
    const d = deps();
    let release: () => void = () => {};
    (d.topNavigation as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise<void>((r) => (release = r)),
    );
    const pending = runDisconnect(d, 'key-1', PATHS);
    expect(readDisconnectStored(d.storage)).toEqual({
      disconnectKey: 'key-1',
      step: 'top_navigation',
    });
    release();
    await pending;
  });

  it('restarts from the top navigation with the same key and reuses no earlier handoff', async () => {
    const d = deps({ core: vi.fn().mockResolvedValue(null) });
    await runDisconnect(d, 'key-1', PATHS);
    await runDisconnect(d, 'key-1', PATHS);
    expect(d.topNavigation).toHaveBeenCalledTimes(2);
    expect(d.topNavigation).toHaveBeenNthCalledWith(2, 'key-1');
    expect(d.core).toHaveBeenCalledTimes(2);
  });

  it('stops before the Lambda call when Core gives no handoff', async () => {
    const d = deps({ core: vi.fn().mockResolvedValue(null) });
    expect(await runDisconnect(d, 'key-1', PATHS)).toBe('incomplete');
    expect(d.lambda).not.toHaveBeenCalled();
  });

  it('does nothing without a disconnectKey', async () => {
    const d = deps();
    expect(await runDisconnect(d, '', PATHS)).toBe('incomplete');
    expect(d.topNavigation).not.toHaveBeenCalled();
  });
});
