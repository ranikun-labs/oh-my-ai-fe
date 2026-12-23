// 429(요청 과다) 안내의 단일 원본. 모든 인증 화면이 같은 문구를 쓴다.
const MAX_SECONDS = 24 * 60 * 60;

// Retry-After의 초. 서버가 헤더를 CORS로 노출하지 않으면 브라우저는 null을 준다. 그때와 이상한 값(0, 음수, 날짜, 하루 초과)은 버린다.
export function readRetryAfter(res: Response): { retryAfter?: number } {
  const raw = res.headers?.get('Retry-After')?.trim() ?? '';
  const seconds = /^\d{1,6}$/.test(raw) ? Number(raw) : 0;
  return isRetryAfter(seconds) ? { retryAfter: seconds } : {};
}

export function isRetryAfter(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_SECONDS;
}

// 확인이 요청 과다가 아닌 이유(서버 장애·응답 유실)로 잠시 안 될 때.
export const TEMPORARY_TEXT = '일시적인 문제일 수 있어요. 잠시 뒤 다시 시도해 주세요.';

export function rateLimitedText(retryAfter?: number): string {
  const when = retryAfter === undefined ? '잠시 뒤' : `약 ${Math.ceil(retryAfter / 60)}분 뒤`;
  return `요청이 많아 잠시 제한됐어요. ${when} 다시 시도해 주세요. 학교나 회사처럼 같은 인터넷을 쓰는 다른 사람의 요청도 함께 세요.`;
}

// 결과가 요청 과다일 때만 문구를 준다.
export function rateLimitTextOf(result: {
  kind: string;
  reason?: string;
  retryAfter?: number;
}): string | null {
  return result.kind === 'error' && result.reason === 'rate_limited'
    ? rateLimitedText(result.retryAfter)
    : null;
}
