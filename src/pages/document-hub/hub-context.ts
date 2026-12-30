import { useEffect, type RefObject } from 'react';
import { useOutletContext } from 'react-router';

import type { ResumeResult } from '@/lib/document-hub/api-session';
import type { Category, DocumentHubClient, DocumentHubErrorCode } from '@/lib/document-hub/types';

// 목록 쪽 칸과 읽기·쓰기 칸이 함께 쓰는 상태. HubLayout이 한 벌만 가진다.
export interface HubContext {
  client: DocumentHubClient;
  categories: Category[];
  // 첫 글을 쓰는 화면인지. 문서가 하나도 없을 때 시작한다. 쓰던 글이 있으면 저장하거나 나갈 때까지 이어진다.
  empty: boolean;
  // 첫 글을 쓰는 사이 다른 곳에서 문서가 생겼으면, 이 화면을 그만두고 목록을 보는 길.
  endFirst: (() => void) | undefined;
  // 첫 글을 쓰기 시작했다고 알린다.
  holdFirst: () => void;
  // 쓰는 사이 로그인이 풀리는 등 볼 수 없게 된 까닭.
  denied: DocumentHubErrorCode | null;
  // 새 탭에서 다시 로그인한 뒤 이 화면을 이어 가는 길. 없으면 복사만 안내한다.
  resume: (() => Promise<ResumeResult>) | undefined;
  // PC에서 주소로 고른 문서가 없을 때 대신 보일 첫 글.
  previewId: string | undefined;
  // 다른 계정으로 바뀌어 쓰던 글만 남겨 둔 화면을 닫는 길. 값이 있으면 저장할 수 없다.
  closeKept: (() => void) | undefined;
  // 고른 카테고리. 문서 허브 안의 링크에 이어 붙여 뒤로 가도 남게 한다. 찾기 말은 search-text에 따로 있다.
  search: string;
  // 문서가 바뀌었을 때 목록과 사용량을 새로 읽는다.
  refresh: () => void;
  // 글을 저장한다는 안내를 확인했는지. 계정·브라우저마다 한 번이다. 확인하기 전에는 글을 보내지 않는다(RPL-633).
  isNoticeSeen: () => boolean;
  confirmNotice: () => void;
  // 저장 성공처럼 잠깐 알릴 문구를 띄운다(Toast). 오류 안내는 쓰지 않는다.
  notify: (text: string) => void;
  // 떠 있는 알림을 바로 내린다. 오류가 생겼을 때 쓴다.
  hush: () => void;
  // 주소로 바로 연 첫 화면이 아니라 화면 안에서 옮겨 왔는지.
  arrived: boolean;
}

// 글을 쓰거나 고르는 칸에 초점이 있는지. 늦게 온 응답이 그 초점을 가져가지 않게 한다.
export const isTyping = () =>
  document.activeElement?.matches('input, textarea, select, dialog *') ?? false;

export const useHub = () => useOutletContext<HubContext>();

// 화면 안에서 옮겨 오면 새 화면의 제목(새 문서는 제목 칸)으로 초점을 옮긴다. 늦게 열려도 옆 칸에서 글자를 치고 있으면 뺏지 않는다.
export function useArrivalFocus(target: RefObject<HTMLElement | null>, ready: boolean) {
  const { arrived } = useHub();
  useEffect(() => {
    if (!ready || !arrived || isTyping()) return;
    target.current?.focus({ preventScroll: true });
    // 제목이 처음 나타날 때 한 번만 옮긴다. arrived는 옆 칸 주소가 바뀌어도 참으로 변하므로 뺀다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}
