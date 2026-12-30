export function candidateLiterals(source: string): string[];
export function findCandidates(distDir: string, markers: string[]): string[];
export const CANDIDATE_SOURCE: string;
export const PRIVACY_SOURCE: string;
export const TERMS_SOURCE: string;
export const LEGAL_SOURCE: string;
export const PUBLISHED_PRIVACY_1_2: string;
export function snapshotLiterals(jsonText: string): string[];
export function publishedBundleProblem(label: string, found: number, total: number): string | null;
export function readOwnerFixed(source: string, name: string): boolean;
export function privacyBundleProblem(
  label: string,
  fixed: boolean,
  found: number,
  total: number,
): string | null;
export function candidateBundleProblem(
  reviewed: boolean,
  expect: boolean,
  found: number,
  total: number,
): string | null;
