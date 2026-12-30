// 서버가 정한 현재 약관·처리방침 버전 조회 응답의 해석(RPL-393). 어떤 버전이 유효한지는 로그인 서버가 정하고, 웹은 응답을 읽기만 한다.
// 응답 형식은 platform-services PR 263(DevAiLegalController)을 따른다. 형식이 다르면 null이고, 호출자는 새 가입만 막는다.
import {
  PRIVACY_VERSION_BEFORE_EMAIL,
  PRIVACY_VERSION_EMAIL,
  PRIVACY_VERSION_HUB,
} from '@/constants/privacy-policy';
import { TERMS_VERSION, TERMS_VERSION_HUB } from '@/constants/terms-version';

// 웹이 문서를 가진 버전. 서버가 이 밖의 버전을 유효하다고 하면 웹은 그 문서를 보여 줄 수 없으므로 가입을 막는다.
export const WEB_TERMS_VERSIONS: readonly string[] = [TERMS_VERSION, TERMS_VERSION_HUB];
export const WEB_PRIVACY_VERSIONS: readonly string[] = [
  PRIVACY_VERSION_BEFORE_EMAIL,
  PRIVACY_VERSION_EMAIL,
  PRIVACY_VERSION_HUB,
];

const SHA256 = /^[0-9a-f]{64}$/;
// 시각은 UTC 오프셋이 붙은 ISO 문자열이어야 한다(서버는 Instant를 Z로 쓴다).
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export interface LegalVersionEntry {
  version: string;
  effectiveAt: string;
  sha256: string;
  reagree?: boolean;
}

export interface LegalCurrent {
  serverTime: string;
  terms: LegalVersionEntry & { reagree: boolean };
  privacy: LegalVersionEntry;
  upcoming: (LegalVersionEntry & { type: 'terms' | 'privacy'; reagree: boolean })[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function entryOf(value: unknown): LegalVersionEntry | null {
  if (!isRecord(value)) return null;
  const { version, effectiveAt, sha256 } = value;
  if (typeof version !== 'string' || version === '') return null;
  if (typeof effectiveAt !== 'string' || !ISO_WITH_OFFSET.test(effectiveAt)) return null;
  if (Number.isNaN(Date.parse(effectiveAt))) return null;
  if (typeof sha256 !== 'string' || !SHA256.test(sha256)) return null;
  return { version, effectiveAt, sha256 };
}

// 응답 본문을 계약 형식으로 해석한다. 하나라도 어긋나면 null이다. 값을 고치거나 채우지 않는다.
export function parseLegalCurrent(body: unknown): LegalCurrent | null {
  if (!isRecord(body)) return null;
  const { serverTime, terms, privacy, upcoming } = body;
  if (typeof serverTime !== 'string' || !ISO_WITH_OFFSET.test(serverTime)) return null;
  const termsEntry = entryOf(terms);
  const privacyEntry = entryOf(privacy);
  if (!termsEntry || !privacyEntry || !isRecord(terms) || !isRecord(privacy)) return null;
  if (typeof terms.reagree !== 'boolean') return null;
  if (!Array.isArray(upcoming)) return null;
  const upcomingEntries: LegalCurrent['upcoming'] = [];
  for (const item of upcoming) {
    const entry = entryOf(item);
    if (!entry || !isRecord(item)) return null;
    if (item.type !== 'terms' && item.type !== 'privacy') return null;
    if (typeof item.reagree !== 'boolean') return null;
    upcomingEntries.push({ ...entry, type: item.type, reagree: item.reagree });
  }
  return {
    serverTime,
    terms: { ...termsEntry, reagree: terms.reagree },
    privacy: privacyEntry,
    upcoming: upcomingEntries,
  };
}

export type SignupVersions = { termsVersion: string; privacyNoticeVersion: string };

// 웹이 게시한 문서 파일의 SHA-256(빌드 때 vite.config.ts가 계산해 넣는다). 키는 종류와 버전을 콜론으로 이은 값이다.
declare const __LEGAL_DOCUMENT_SHA256__: Record<string, string>;

export function webSha256(type: 'terms' | 'privacy', version: string): string | null {
  return __LEGAL_DOCUMENT_SHA256__[type + ':' + version] ?? null;
}

// 가입 요청에 보낼 버전. 서버의 현재 약관·처리방침이 웹이 게시한 파일과 같을 때만 준다.
// 웹에 없는 버전이거나 해시가 다르면 null이고 새 가입을 막는다. 로그인은 영향이 없다.
export function signupVersionsFrom(current: LegalCurrent): SignupVersions | null {
  if (!WEB_TERMS_VERSIONS.includes(current.terms.version)) return null;
  if (!WEB_PRIVACY_VERSIONS.includes(current.privacy.version)) return null;
  if (webSha256('terms', current.terms.version) !== current.terms.sha256) return null;
  if (webSha256('privacy', current.privacy.version) !== current.privacy.sha256) return null;
  return { termsVersion: current.terms.version, privacyNoticeVersion: current.privacy.version };
}
