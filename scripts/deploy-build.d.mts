export const LEGAL_HASH_VAR: string;
export function legalApprovalProblem(
  env: Record<string, unknown>,
  currentHash: string | null | undefined,
): 'missing' | 'format' | 'file' | 'mismatch' | null;
export function approvedPublicValues(canonical: {
  api: string;
  oauth: string;
  mcpHost: string;
}): Record<string, string>;
export function fillMissingPublicVars(
  env: Record<string, unknown>,
  canonical: { api: string; oauth: string; mcpHost: string },
  missing: string[],
): Record<string, unknown>;
export function failureMessages(result: {
  ok: false;
  stage: string;
  kind?: string;
  code?: number;
  problems?: unknown;
}): string[];
