import { createContext, useContext } from 'react';

export type HomeSessionStatus = 'checking' | 'guest' | 'signed_in' | 'error';
export const HomeSessionContext = createContext<{
  status: HomeSessionStatus;
  retry: () => void;
} | null>(null);

export const useHomeSession = () => useContext(HomeSessionContext);
