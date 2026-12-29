import type { DocumentHubErrorCode, Usage } from '@/lib/document-hub/types';

export { DEFAULT_CATEGORY_NAME } from '@/lib/document-hub/default-box';

const ERROR_TEXT: Record<DocumentHubErrorCode, string> = {
  INVALID_REQUEST: '입력한 내용을 다시 확인해 주세요.',
  INVALID_CURSOR: '목록이 바뀌었어요. 다시 불러와 주세요.',
  UNAUTHENTICATED: '로그인이 필요해요.',
  DEV_AI_NOT_GRANTED: '로그인한 계정에 문서 허브 이용 권한이 없어요.',
  DOCUMENT_HUB_CLOSED: '지금은 문서 허브를 쓸 수 없어요.',
  CATEGORY_NOT_FOUND: '카테고리를 찾을 수 없어요. 이미 삭제됐을 수 있어요.',
  DOCUMENT_NOT_FOUND: '문서를 찾을 수 없어요. 이미 삭제됐을 수 있어요.',
  VERSION_CONFLICT: '다른 곳에서 먼저 바뀌었어요. 새로 불러온 내용을 확인하고 다시 해 주세요.',
  CATEGORY_NAME_CONFLICT: '같은 이름의 카테고리가 이미 있어요.',
  CATEGORY_NOT_EMPTY: '문서가 남아 있어서 삭제할 수 없어요. 문서를 먼저 옮겨 주세요.',
  CATEGORY_LIMIT_REACHED: '카테고리를 더 만들 수 없어요. 안 쓰는 카테고리를 정리해 주세요.',
  DOCUMENT_LIMIT_REACHED: '문서를 더 만들 수 없어요. 안 쓰는 문서를 정리해 주세요.',
  STORAGE_QUOTA_EXCEEDED: '저장 공간이 부족해서 저장하지 못했어요.',
  IDEMPOTENCY_KEY_REUSED: '요청을 처리하지 못했어요. 다시 눌러 주세요.',
  DOCUMENT_TOO_LARGE: '글이 너무 길어요. 둘로 나눠서 저장해 주세요.',
  RATE_LIMITED: '요청이 많아요. 잠시 뒤 다시 해 주세요.',
  TEMPORARILY_UNAVAILABLE: '지금은 연결이 어려워요. 잠시 뒤 다시 해 주세요.',
  WRITES_PAUSED: '지금은 저장을 잠시 멈췄어요. 읽기와 내려받기는 할 수 있어요.',
};

export const errorText = (code: DocumentHubErrorCode) => ERROR_TEXT[code];

// 용량은 퍼센트로만 말한다. 조금이라도 쓰고 있으면 0%라고 하지 않는다.
export function usageText({ usedPercent, state }: Usage): string {
  if (state !== 'empty' && usedPercent === 0) return '1% 미만 사용 중';
  return `${usedPercent}% 사용 중`;
}

export function formatDay(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return '오늘';
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat('ko-KR', {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: 'long',
    day: 'numeric',
  }).format(date);
}

// 목록을 날짜로 묶는 이름. 목록은 최근 수정순이라 같은 묶음끼리 이어져 있다.
export function dayGroup(iso: string, now = new Date()): '오늘' | '지난 7일' | '그 전' {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const time = new Date(iso).getTime();
  if (time >= today.getTime()) return '오늘';
  today.setDate(today.getDate() - 7);
  return time >= today.getTime() ? '지난 7일' : '그 전';
}

// 미리 보일 첫머리. 화면에는 글자로만 넣으므로 여기서는 Markdown 기호를 덜어 읽기 쉽게만 한다.
export function excerptOf(source: string): string {
  return source
    .slice(0, 2000)
    .split('\n')
    .filter((line) => !/^\s*(#|\||```|---|!\[)/.test(line))
    .join(' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|\s)([-*+>]|\d+\.)\s+(\[[ xX]\]\s+)?/g, ' ')
    .replace(/[*_~`]{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}
