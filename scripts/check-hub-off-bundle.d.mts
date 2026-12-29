export function candidateLiterals(source: string): string[];
export function findCandidates(distDir: string, markers: string[]): string[];
export const CANDIDATE_SOURCE: string;
export const PRIVACY_SOURCE: string;
export const TERMS_SOURCE: string;
export const LEGAL_SOURCE: string;
export function readLegalReviewed(source: string): boolean;
export function privacyBundleProblem(
  reviewed: boolean,
  found: number,
  total: number,
): string | null;
export function candidateBundleProblem(
  reviewed: boolean,
  expect: boolean,
  found: number,
  total: number,
): string | null;
