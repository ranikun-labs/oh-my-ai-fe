export const LEGAL_FILES: string[];
export const LEGAL_HASH_VAR: string;
export function legalHash(files: Record<string, string>): string;
export function readLegalFiles(root: string): Record<string, string>;
