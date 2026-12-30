export const LEGAL_FILES: string[];
export const LEGAL_APPROVED_FILE: string;
export function legalHash(files: Record<string, string>): string;
export function readLegalFiles(root: string): Record<string, string>;
export function readLegalApproved(root: string): string | null;
