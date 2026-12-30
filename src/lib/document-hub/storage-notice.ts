// 저장 안내를 확인했다는 표시(RPL-633). 키에는 계정 번호(sub)의 SHA-256 값만 넣고, 저장값은 '1'뿐이다.
// 계정을 모르거나 저장소를 읽지 못하면 '확인하지 않음'으로 본다. 그러면 다시 묻고, 저장 자체는 막지 않는다.
import { sha256Hex } from '@/lib/sha256';

// 안내 문구의 판. 안내의 뜻이 바뀌면 v2로 올린다.
const PREFIX = 'devai.hub.storage-notice.v1.';

export function storageNoticeKey(account: string): string {
  return PREFIX + sha256Hex(account);
}

export function hasSeenStorageNotice(key: string | null): boolean {
  if (key === null) return false;
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function markStorageNoticeSeen(key: string | null): void {
  if (key === null) return;
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // 저장소가 막혔으면 이 화면의 메모리 표시만 남는다.
  }
}
