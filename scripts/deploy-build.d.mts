export const LEGAL_HASH_VAR: string;
export function legalApprovalProblem(
  env: Record<string, unknown>,
  currentHash: string | null | undefined,
): 'missing' | 'format' | 'file' | 'mismatch' | null;
export function failureMessages(result: {
  ok: false;
  stage: string;
  kind?: string;
  code?: number;
  problems?: unknown;
}): string[];
