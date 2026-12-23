import { useEffect, type RefObject } from 'react';
import { useOutletContext } from 'react-router';

import type { Category, DocumentHubClient } from '@/lib/document-hub/types';

// 목록 쪽 칸과 읽기·쓰기 칸이 함께 쓰는 상태. HubLayout이 한 벌만 가진다.
export interface HubContext {
  client: DocumentHubClient;
  categories: Category[];
  // 문서가 하나도 없는지. 그러면 첫 화면이 곧 첫 글을 쓰는 화면이다.
  empty: boolean;
  // PC에서 주소로 고른 문서가 없을 때 대신 보일 첫 글.
  previewId: string | undefined;
  // 고른 카테고리와 찾기 말. 문서 허브 안의 모든 링크에 이어 붙여 뒤로 가도 남게 한다.
  search: string;
  // 문서가 바뀌었을 때 목록과 사용량을 새로 읽는다.
  refresh: () => void;
  // 주소로 바로 연 첫 화면이 아니라 화면 안에서 옮겨 왔는지.
  arrived: boolean;
}

export const useHub = () => useOutletContext<HubContext>();

// 화면 안에서 옮겨 오면 새 화면의 제목(새 문서는 제목 칸)으로 초점을 옮긴다. 늦게 열려도 옆 칸에서 글자를 치고 있으면 뺏지 않는다.
export function useArrivalFocus(target: RefObject<HTMLElement | null>, ready: boolean) {
  const { arrived } = useHub();
  useEffect(() => {
    if (!ready || !arrived || document.activeElement instanceof HTMLInputElement) return;
    target.current?.focus({ preventScroll: true });
    // 제목이 처음 나타날 때 한 번만 옮긴다. arrived는 옆 칸 주소가 바뀌어도 참으로 변하므로 뺀다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}
