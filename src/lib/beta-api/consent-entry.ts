// 동의 흐름 진입 쿼리(G3) 파서. /login이 받는 쿼리는 clientId·interactionUid·bindingHash 세 개뿐이다. 인증 연결이 켜진 경로에서만 네 번째 scope가 필수로 추가된다(계약 §10.2 #116 G3·G5, 미발효 Draft). 꺼짐에서는 scope를 거부한다.
// scope는 통과·전달용이다. 화면 표시에 쓰지 않는다(화면은 서버 G4 응답의 client.scopes 기준). 값은 화면 표시와 핸드오프 기록용일 뿐 인증 근거가 아니다. 최종 판정은 서버가 한다.
// 형식이 하나라도 어긋나면 동의 흐름에 들어가지 않는다. 통과한 값은 메모리(라우터 state)로만 넘기고
// URL·storage·로그에 다시 쓰지 않는다.

import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { OFFICIAL_CLIENT_URLS } from '@/lib/beta-api/client-apps';

export interface ConsentEntry {
  clientId: string;
  interactionUid: string;
  bindingHash: string;
  // 선택. 정규 형태(G5 a~g)인 값만 통과한다. 표시에는 쓰지 않는다.
  scope?: string;
}

export type ConsentEntryParse =
  { kind: 'none' } | { kind: 'ok'; entry: ConsentEntry } | { kind: 'invalid' };

// 허용 파라미터 규칙 표. 파라미터를 추가하려면 이 표에 한 줄만 더하고 ConsentEntry 타입에 필드를 더한다.
// 표에 없는 이름은 미지 이름으로 거부한다(예: 계약 발효 전의 scope).
// clientId: 기존 형식([A-Za-z0-9_-]{1,64})에 공식 클라이언트 URL 두 개만 글자 그대로 더한다.
const escapeForRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const ENTRY_RULES = {
  clientId: new RegExp(
    `^(?:[A-Za-z0-9_-]{1,64}|${OFFICIAL_CLIENT_URLS.map(escapeForRegExp).join('|')})$`,
  ),
  interactionUid: /^[\x21-\x7e]{1,128}$/,
  bindingHash: /^[0-9a-f]{64}$/,
} as const satisfies Record<'clientId' | 'interactionUid' | 'bindingHash', RegExp>;
const NAMES = Object.keys(ENTRY_RULES) as Array<keyof typeof ENTRY_RULES>;
const ALLOWED_QUERY_NAMES: readonly string[] = [...NAMES, 'scope'];
const MAX_QUERY_BYTES = 512; // scope 쌍을 뺀 쿼리 한도. scope 자체는 정규 형태 검사(최대 256바이트)가 제한한다.

// scope 정규 형태(계약 G5 a~g). 상수는 제안값이며 Owner 확정 전이다. 서버(oh-my-ai server/oauth/scope-normalize.mjs)와 같은 규칙이다.
// fail-closed: 고쳐서 받지 않는다. 이미 정규(중복 없음, 바이트 오름차순, 단일 공백)인 값만 통과한다.
export const SCOPE_TOKEN_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
export const SCOPE_MAX_TOKENS = 16;
export const SCOPE_MAX_BYTES = 256;
const MAX_SCOPE_PAIR_BYTES = 3 * SCOPE_MAX_BYTES + 8; // 모든 문자가 %XX로 인코딩된 경우의 'scope=' 쌍 상한

export function isCanonicalScope(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw === '') return false;
  const tokens = raw.split(' ');
  if (tokens.length > SCOPE_MAX_TOKENS || !tokens.every((t) => SCOPE_TOKEN_RE.test(t)))
    return false;
  // 토큰은 ASCII뿐이라 문자열 비교가 바이트 비교와 같다. 엄격한 오름차순이면 중복도 없다.
  for (let i = 1; i < tokens.length; i += 1) if (!(tokens[i - 1] < tokens[i])) return false;
  return new TextEncoder().encode(raw).length <= SCOPE_MAX_BYTES;
}

function matchesRules(value: Record<string, unknown>): boolean {
  const base = NAMES.every((name) => {
    const v = value[name];
    return typeof v === 'string' && ENTRY_RULES[name].test(v);
  });
  // 인증 연결이 켜진 경로에서는 scope가 필수다(계약 G3·G5). 꺼짐에서는 scope를 받지 않는다(예전처럼 미지 이름으로 거부).
  if (!DEVAI_AUTH_ENABLED) return base && value.scope === undefined;
  return base && value.scope !== undefined && isCanonicalScope(value.scope);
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
  const pairs = raw.split('&');
  // 꺼짐에서는 scope 전용 길이 예외를 두지 않는다(일반 쿼리 한도와 미지 이름 거부가 그대로 적용된다).
  const scopePairs = DEVAI_AUTH_ENABLED ? pairs.filter((pair) => pair.startsWith('scope=')) : [];
  const otherBytes = new TextEncoder().encode(
    pairs.filter((pair) => !scopePairs.includes(pair)).join('&'),
  ).length;
  const scopeBytes = new TextEncoder().encode(scopePairs.join('&')).length;
  if (otherBytes > MAX_QUERY_BYTES || scopeBytes > MAX_SCOPE_PAIR_BYTES) return { kind: 'invalid' };

  const params = new URLSearchParams(raw);
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (!(DEVAI_AUTH_ENABLED ? ALLOWED_QUERY_NAMES : NAMES).includes(key)) {
      return { kind: 'invalid' };
    }
    if (seen.has(key)) return { kind: 'invalid' };
    seen.add(key);
  }
  const candidate: Record<string, string | null> = {};
  for (const name of NAMES) candidate[name] = params.get(name);
  const scope = params.get('scope');
  if (scope !== null) candidate.scope = scope;
  return isConsentEntry(candidate) ? { kind: 'ok', entry: candidate } : { kind: 'invalid' };
}

// '다시 로그인' 표시. 같은 연결 요청에서 이미 한 번 다시 로그인했는지만 라우터 state로 넘긴다. 인증 근거로 쓰지 않는다.
export function reauthState(entry: ConsentEntry): { reauthFor: string } {
  return { reauthFor: entry.interactionUid };
}

export function isReauthFor(state: unknown, interactionUid: string): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as { reauthFor?: unknown }).reauthFor === interactionUid
  );
}

// 동의 화면에서 로그인 화면으로 돌아가는 경로. 받은 진입값(scope 포함)만 쿼리로 넘기고, 파서를 통과하지 못하면 쿼리 없이 /login으로 보낸다.
// 토큰·nonce는 절대 넣지 않는다.
export function buildLoginPath(entry: ConsentEntry): string {
  const q = new URLSearchParams({
    clientId: entry.clientId,
    interactionUid: entry.interactionUid,
    bindingHash: entry.bindingHash,
    // scope가 빠지면 로그인 뒤 허용 화면으로 돌아오지 못한다.
    ...(entry.scope !== undefined ? { scope: entry.scope } : {}),
  }).toString();
  return parseConsentEntry(q).kind === 'ok'
    ? `${BETA_ROUTE_PATHS.login}?${q}`
    : BETA_ROUTE_PATHS.login;
}
