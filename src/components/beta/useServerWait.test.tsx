import { StrictMode, type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useServerWait } from '@/components/beta/useServerWait';
import type { WakeTransport } from '@/lib/beta-api/wake';

function countingTransport(readyValue: boolean) {
  const calls = { ready: 0, wake: 0 };
  const transport: WakeTransport = {
    ready: async () => {
      calls.ready += 1;
      return readyValue ? { kind: 'ready' } : { kind: 'not_ready' };
    },
    wake: async () => {
      calls.wake += 1;
      return { kind: 'accepted' };
    },
  };
  return { transport, calls };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('useServerWait', () => {
  it('sends nothing on mount, even under StrictMode double effects', () => {
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    renderHook(() => useServerWait(), { wrapper });
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('stops the wait and any pending poll when the screen unmounts', async () => {
    vi.useFakeTimers();
    const { transport, calls } = countingTransport(false);
    const { result, unmount } = renderHook(() => useServerWait());

    let pending: Promise<unknown> | undefined;
    await act(async () => {
      pending = result.current.run(transport);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls).toEqual({ ready: 1, wake: 1 });

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    await expect(pending).resolves.toEqual({ kind: 'cancelled' });
    // 언마운트 뒤에는 ready 조회가 더 나가지 않는다.
    expect(calls).toEqual({ ready: 1, wake: 1 });
  });

  it('refuses a second run while one wait is still in progress', async () => {
    vi.useFakeTimers();
    const { transport, calls } = countingTransport(false);
    const { result } = renderHook(() => useServerWait());

    let first: Promise<unknown> | undefined;
    let second: unknown;
    await act(async () => {
      first = result.current.run(transport);
      second = await result.current.run(transport);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(second).toBeNull();
    expect(calls.wake).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    await expect(first).resolves.toEqual({ kind: 'timeout' });
  });
});
