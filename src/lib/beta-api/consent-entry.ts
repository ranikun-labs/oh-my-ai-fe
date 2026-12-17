// 동의 흐름 진입 쿼리(G3) 파서. /login이 받는 쿼리는 clientId·interactionUid·bindingHash 세 개뿐이다.
// 세 값은 화면 표시와 핸드오프 기록용일 뿐 인증 근거가 아니다. 최종 판정은 서버가 한다.
// 형식이 하나라도 어긋나면 동의 흐름에 들어가지 않는다. 통과한 값은 메모리(라우터 state)로만 넘기고
// URL·storage·로그에 다시 쓰지 않는다.

export interface ConsentEntry {
  clientId: string;
  interactionUid: string;
  bindingHash: string;
}

export type ConsentEntryParse =
  { kind: 'none' } | { kind: 'ok'; entry: ConsentEntry } | { kind: 'invalid' };

const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const INTERACTION_UID = /^[\x21-\x7e]{1,128}$/;
const BINDING_HASH = /^[0-9a-f]{64}$/;
const NAMES = ['clientId', 'interactionUid', 'bindingHash'] as const;
const MAX_QUERY_BYTES = 512;

export function isConsentEntry(value: unknown): value is ConsentEntry {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.clientId === 'string' &&
    CLIENT_ID.test(v.clientId) &&
    typeof v.interactionUid === 'string' &&
    INTERACTION_UID.test(v.interactionUid) &&
    typeof v.bindingHash === 'string' &&
    BINDING_HASH.test(v.bindingHash)
  );
}

// search는 location.search 원문('?'로 시작 가능). 쿼리가 비어 있으면 일반 로그인 진입이라 'none'이다.
export function parseConsentEntry(search: string): ConsentEntryParse {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  if (raw === '') return { kind: 'none' };
  if (new TextEncoder().encode(raw).length > MAX_QUERY_BYTES) return { kind: 'invalid' };

  const params = new URLSearchParams(raw);
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (!(NAMES as readonly string[]).includes(key)) return { kind: 'invalid' };
    if (seen.has(key)) return { kind: 'invalid' };
    seen.add(key);
  }
  const entry = {
    clientId: params.get('clientId'),
    interactionUid: params.get('interactionUid'),
    bindingHash: params.get('bindingHash'),
  };
  return isConsentEntry(entry) ? { kind: 'ok', entry } : { kind: 'invalid' };
}
