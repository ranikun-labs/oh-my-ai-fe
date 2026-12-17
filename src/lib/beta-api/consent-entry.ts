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

// 허용 파라미터 규칙 표. 파라미터를 추가하려면 이 표에 한 줄만 더하고 ConsentEntry 타입에 필드를 더한다.
// 표에 없는 이름은 미지 이름으로 거부한다(예: 계약 발효 전의 scope).
const ENTRY_RULES = {
  clientId: /^[A-Za-z0-9_-]{1,64}$/,
  interactionUid: /^[\x21-\x7e]{1,128}$/,
  bindingHash: /^[0-9a-f]{64}$/,
} as const satisfies Record<keyof ConsentEntry, RegExp>;
const NAMES = Object.keys(ENTRY_RULES) as Array<keyof ConsentEntry>;
const MAX_QUERY_BYTES = 512;

function matchesRules(value: Record<string, unknown>): boolean {
  return NAMES.every((name) => {
    const v = value[name];
    return typeof v === 'string' && ENTRY_RULES[name].test(v);
  });
}

export function isConsentEntry(value: unknown): value is ConsentEntry {
  return (
    typeof value === 'object' && value !== null && matchesRules(value as Record<string, unknown>)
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
    if (!Object.hasOwn(ENTRY_RULES, key)) return { kind: 'invalid' };
    if (seen.has(key)) return { kind: 'invalid' };
    seen.add(key);
  }
  const candidate: Record<string, string | null> = {};
  for (const name of NAMES) candidate[name] = params.get(name);
  return isConsentEntry(candidate) ? { kind: 'ok', entry: candidate } : { kind: 'invalid' };
}
