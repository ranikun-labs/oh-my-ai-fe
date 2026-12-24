import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

import { DocumentHubNavLink } from './DocumentHubNavLink';

const auth = vi.hoisted(() => {
  let status = 'signed_out';
  const listeners = new Set<() => void>();
  return {
    getStatus: () => status,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next: string) => {
      status = next;
      listeners.forEach((listener) => listener());
    },
  };
});
vi.mock('@/lib/devai-auth', () => ({ devAiAuth: auth }));

it('shows the menu only while signed in', () => {
  render(
    <MemoryRouter>
      <DocumentHubNavLink />
    </MemoryRouter>,
  );
  expect(screen.queryByRole('link')).toBeNull();
  act(() => auth.set('signed_in'));
  expect(screen.getByRole('link', { name: '문서 허브' })).toHaveAttribute('href', '/documents');
  act(() => auth.set('signed_out'));
  expect(screen.queryByRole('link')).toBeNull();
});
