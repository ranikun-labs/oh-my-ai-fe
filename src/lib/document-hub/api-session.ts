// 문서 허브 Web API 연결(RPL-633). 계약: harness-foundation-docs의 document-hub-contract.md, document-hub-openapi.yaml(발효 전).
//
// 규칙
// - 토큰은 devai-auth가 메모리에 든 값을 요청할 때만 읽는다. 따로 저장하거나 주소, 로그에 남기지 않는다. 쿠키도 보내지 않는다.
// - 401은 서버가 처리하기 전에 거절한 것이라, 갱신 1회 뒤 같은 요청을 한 번만 다시 보낸다.
// - WRITES_PAUSED(쓰기 중단)는 반영되지 않은 것이 확실하다. 다만 같은 키의 앞선 결과는 여전히 모를 수 있다(saving.ts).
// - 응답이 없거나 TEMPORARILY_UNAVAILABLE이면 처리됐는지 모른다. 저절로 다시 보내지 않는다. 사람이 다시 누르면 만들기는 같은 키로,
//   수정과 삭제는 같은 버전으로 가므로 두 번 반영되지 않는다. 이미 반영됐는지는 다시 읽어 확인한다.
// - 이 연결은 계정 하나의 것이다. 로그아웃하거나 계정이 달라지면 끝나고, 그 뒤에 온 응답은 버린다.
// - 한 번 누른 일은 갱신, 다시 보내기, 반영됐는지 확인하는 읽기까지 합쳐 상한이 하나다.
import type { DevAiAuthClient } from '@/lib/devai-auth/client';

import { storageNoticeKey } from './storage-notice';

import type {
  Category,
  DocumentHubClient,
  DocumentHubErrorCode,
  DocumentSummary,
  HubDocument,
  HubResult,
  Usage,
} from './types';

const BASE = '/api/v1/document-hub';
// 한 번 누른 일을 끝낼 때까지의 상한.
export const HUB_REQUEST_TIMEOUT_MS = 20_000;

const STATUS_OF: Record<DocumentHubErrorCode, number> = {
  INVALID_REQUEST: 400,
  INVALID_CURSOR: 400,
  UNAUTHENTICATED: 401,
  DEV_AI_NOT_GRANTED: 403,
  DOCUMENT_HUB_CLOSED: 403,
  CATEGORY_NOT_FOUND: 404,
  DOCUMENT_NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  CATEGORY_NAME_CONFLICT: 409,
  CATEGORY_NOT_EMPTY: 409,
  CATEGORY_LIMIT_REACHED: 409,
  DOCUMENT_LIMIT_REACHED: 409,
  STORAGE_QUOTA_EXCEEDED: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  DOCUMENT_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  TEMPORARILY_UNAVAILABLE: 503,
  WRITES_PAUSED: 503,
};

export type HubAuth = Pick<
  DevAiAuthClient,
  'getAccessToken' | 'refreshSession' | 'getRefreshIssue' | 'restoreSession' | 'subscribe'
>;

// 연결이 끝난 까닭. 사람이 로그아웃했거나, 다른 계정으로 바뀌었다.
export type EndReason = 'signed_out' | 'switched';

export type ResumeResult = 'resumed' | 'signed_out' | 'unavailable' | 'ended';

interface SessionConfig {
  // 승인된 API 주소만 넘긴다(entry.tsx).
  origin: string;
  auth: HubAuth;
  // 처음 열 때 로그인이 없으면 갱신 쿠키로 한 번 되살린다(RPL-633). 로그아웃 뒤 다시 시작할 때는 끈다.
  restoreOnStart?: boolean;
  // false면 되살리지 않는다. 로그아웃이 진행 중이거나 실패한 상태가 여기에 해당한다.
  canRestore?: () => boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

type Outcome<T> =
  | { ok: true; value: T }
  // unknown: 쓰기가 반영됐는지 모른다.
  | { ok: false; error: DocumentHubErrorCode; unknown?: boolean };

interface HubRequest<T> {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  idempotencyKey?: string;
  expected: number;
  // 성공 응답을 읽는다. 모양이 다르면 null이다.
  read: (body: unknown) => T | null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// --- 응답 확인. 틀린 값을 화면에 흘리지 않는다.
type Fields = Record<string, unknown>;
const fieldsOf = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? (value as Fields) : {};
const isText = (value: unknown): value is string => typeof value === 'string';
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isTime = (value: unknown): value is string =>
  isText(value) && !Number.isNaN(Date.parse(value));

function readCategory(body: unknown): Category | null {
  const { id, name, documentCount, version, createdAt, updatedAt } = fieldsOf(body);
  return isText(id) &&
    isText(name) &&
    isCount(documentCount) &&
    isCount(version) &&
    isTime(createdAt) &&
    isTime(updatedAt)
    ? { id, name, documentCount, version, createdAt, updatedAt }
    : null;
}

function readSummary(body: unknown): DocumentSummary | null {
  const { id, title, categoryId, sizeBytes, version, source, createdAt, updatedAt } =
    fieldsOf(body);
  return isText(id) &&
    isText(title) &&
    isText(categoryId) &&
    isCount(sizeBytes) &&
    isCount(version) &&
    (source === 'web' || source === 'mcp') &&
    isTime(createdAt) &&
    isTime(updatedAt)
    ? { id, title, categoryId, sizeBytes, version, source, createdAt, updatedAt }
    : null;
}

function readDocument(body: unknown): HubDocument | null {
  const { document, content } = fieldsOf(body);
  const summary = readSummary(document);
  return summary !== null && isText(content) ? { document: summary, content } : null;
}

function readItems<T>(body: unknown, read: (item: unknown) => T | null): T[] | null {
  const { items } = fieldsOf(body);
  if (!Array.isArray(items)) return null;
  const all = items.map(read);
  return all.includes(null) ? null : (all as T[]);
}

function readUsage(body: unknown): Usage | null {
  const { usedPercent, state, documentCount, categoryCount } = fieldsOf(body);
  return isCount(usedPercent) &&
    usedPercent <= 100 &&
    (state === 'empty' || state === 'normal' || state === 'near_limit' || state === 'full') &&
    isCount(documentCount) &&
    isCount(categoryCount)
    ? { usedPercent, state, documentCount, categoryCount }
    : null;
}

// 정해진 코드가 정해진 상태로 왔을 때만 그 뜻으로 읽는다. 앞단(게이트웨이)이 준 404를 '삭제됨'으로 읽지 않는다.
function errorOf(status: number, body: unknown): DocumentHubErrorCode {
  const { error } = fieldsOf(body);
  if (isText(error) && Object.hasOwn(STATUS_OF, error)) {
    const code = error as DocumentHubErrorCode;
    if (STATUS_OF[code] === status) return code;
  }
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 413) return 'DOCUMENT_TOO_LARGE';
  if (status === 429) return 'RATE_LIMITED';
  return 'TEMPORARILY_UNAVAILABLE';
}

// 토큰의 계정 번호(sub). 같은 계정인지 견주는 데만 쓴다. 권한 판단은 서버가 한다.
function accountOf(token: string | null): string | null {
  try {
    const part = token?.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    if (!part) return null;
    const { sub } = fieldsOf(JSON.parse(atob(part)));
    return isText(sub) && sub !== '' ? sub : null;
  } catch {
    return null;
  }
}

const signedOut = { ok: false, error: 'UNAUTHENTICATED' } as const;
// 번호가 UUID가 아니면 서버도 404를 준다. 주소를 바꾸는 값('..' 등)을 요청에 넣지 않는다.
const missing = (error: 'CATEGORY_NOT_FOUND' | 'DOCUMENT_NOT_FOUND') =>
  ({ ok: false, error }) as const;

function strip<T>(outcome: Outcome<T>): HubResult<T> {
  return outcome.ok ? outcome : { ok: false, error: outcome.error };
}

export function createDocumentHubSession(config: SessionConfig) {
  const { auth } = config;
  const timeoutMs = config.timeoutMs ?? HUB_REQUEST_TIMEOUT_MS;
  let token = auth.getAccessToken();
  let account = accountOf(token);
  // 처음부터 로그인이 없었던 연결만 복구한다. 나중에 토큰이 없어진 연결은 복구하지 않는다.
  const startedSignedOut = token === null;
  let ended = false;
  let onEnded: ((reason: EndReason) => void) | null = null;
  // 여기서 시작한 갱신이 도는 동안 생긴 로그아웃은 '로그인이 풀린 것'으로 본다. 그 밖의 로그아웃은 사람이 한 것이다.
  let renewing = 0;
  const everything = new AbortController();
  // 처음 열 때의 복구는 한 번만 시도한다. 동시에 온 요청은 같은 시도의 결과를 함께 기다린다.
  let restoreAttempt: Promise<boolean> | null = null;

  function end(reason: EndReason): void {
    if (ended) return;
    ended = true;
    everything.abort();
    onEnded?.(reason);
  }

  // 지금 토큰이 이 연결을 시작한 계정의 것일 때만 돌려준다. 계정을 확인할 수 없는 새 토큰은 다른 계정으로 본다.
  // adopt: 처음 열 때의 복구가 얻은 계정을 받아들일 때만 true다. 그 밖의 새 토큰은 다른 계정으로 보고 끝낸다.
  function currentToken(adopt = false): string | null {
    if (ended) return null;
    const now = auth.getAccessToken();
    if (now !== null && now !== token) {
      // 처음 열 때 로그인이 없었다면 복구로 얻은 계정을 이 연결의 계정으로 삼는다.
      if (adopt && token === null && account === null) {
        account = accountOf(now);
        if (account === null) {
          end('switched');
          return null;
        }
        token = now;
        return now;
      }
      if (account === null || accountOf(now) !== account) {
        end('switched');
        return null;
      }
      token = now;
    }
    return now;
  }

  async function renew(work: () => Promise<boolean>): Promise<boolean> {
    renewing += 1;
    try {
      return await work();
    } finally {
      renewing -= 1;
    }
  }

  // 응답이 없으면(연결 끊김, 시간 초과, 본문이 오다 끊김) null이다.
  async function attempt(
    request: HubRequest<unknown>,
    bearer: string,
    signal: AbortSignal,
  ): Promise<{ status: number; body: unknown } | null> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${bearer}`,
    };
    if (request.body !== undefined) headers['Content-Type'] = 'application/json';
    if (request.idempotencyKey !== undefined) headers['Idempotency-Key'] = request.idempotencyKey;
    try {
      const response = await (config.fetchImpl ?? globalThis.fetch)(
        `${config.origin}${BASE}${request.path}`,
        {
          method: request.method,
          headers,
          ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
          signal,
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
        },
      );
      const text = await response.text();
      let body: unknown = null;
      try {
        body = JSON.parse(text);
      } catch {
        // JSON이 아니면 상태만 본다.
      }
      return { status: response.status, body };
    } catch {
      return null;
    }
  }

  async function run<T>(request: HubRequest<T>, signal: AbortSignal): Promise<Outcome<T>> {
    const unknown = request.method !== 'GET';
    let bearer = currentToken();
    if (bearer === null) {
      if (ended || config.restoreOnStart === false || !startedSignedOut) return signedOut;
      if (config.canRestore?.() === false) return signedOut;
      restoreAttempt ??= renew(auth.restoreSession);
      if (!(await restoreAttempt)) {
        const issue = auth.getRefreshIssue();
        if (issue === null) return signedOut;
        // 잠깐 안 된 것이다(429, 5xx, 연결 끊김). 기록을 비워 다음 요청이 다시 복구하게 한다.
        restoreAttempt = null;
        return {
          ok: false,
          error: issue.reason === 'rate_limited' ? 'RATE_LIMITED' : 'TEMPORARILY_UNAVAILABLE',
        };
      }
      // 기다리는 사이 로그아웃이 시작됐거나 실패했으면 복구 결과를 쓰지 않고 연결을 끝낸다.
      if (config.canRestore?.() === false) {
        end('signed_out');
        return signedOut;
      }
      bearer = currentToken(true);
      if (bearer === null) return signedOut;
    }
    let answer = await attempt(request, bearer, signal);
    if (answer?.status === 401) {
      const now = currentToken();
      if (now === null) return signedOut;
      // 그사이 다른 요청이 갱신했으면 다시 갱신하지 않는다.
      if (now === bearer && !(await renew(auth.refreshSession))) {
        const issue = auth.getRefreshIssue();
        if (issue === null) return signedOut;
        // 로그인은 남아 있고 갱신만 못 했다. 원래 요청은 거절된 것이 확실하다.
        return {
          ok: false,
          error: issue.reason === 'rate_limited' ? 'RATE_LIMITED' : 'TEMPORARILY_UNAVAILABLE',
        };
      }
      // 이미 실패로 알린 뒤라면 늦게 보내지 않는다.
      if (signal.aborted) return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
      bearer = currentToken();
      if (bearer === null) return signedOut;
      answer = await attempt(request, bearer, signal);
    }
    if (answer === null) return { ok: false, error: 'TEMPORARILY_UNAVAILABLE', unknown };
    if (answer.status === request.expected) {
      const value = request.read(answer.body);
      return value === null
        ? { ok: false, error: 'TEMPORARILY_UNAVAILABLE', unknown }
        : { ok: true, value };
    }
    const error = errorOf(answer.status, answer.body);
    return { ok: false, error, unknown: unknown && error === 'TEMPORARILY_UNAVAILABLE' };
  }

  // 시간이 다 되면 요청을 끊고, 끊기지 않는 일(갱신 대기 등)도 기다리지 않는다. 화면의 잠금이 반드시 풀린다.
  const deadline = () => performance.now() + timeoutMs;
  async function call<T>(request: HubRequest<T>, until = deadline()): Promise<Outcome<T>> {
    if (ended) return signedOut;
    const controller = new AbortController();
    const stop = () => controller.abort();
    const timer = setTimeout(stop, Math.max(0, until - performance.now()));
    everything.signal.addEventListener('abort', stop);
    const cut = new Promise<Outcome<T>>((resolve) => {
      controller.signal.addEventListener('abort', () =>
        resolve({
          ok: false,
          error: 'TEMPORARILY_UNAVAILABLE',
          unknown: request.method !== 'GET',
        }),
      );
    });
    try {
      const outcome = await Promise.race([run(request, controller.signal), cut]);
      // 기다리는 사이 계정이 바뀌었으면 앞 계정의 응답을 버린다.
      currentToken();
      return ended ? signedOut : outcome;
    } finally {
      clearTimeout(timer);
      everything.signal.removeEventListener('abort', stop);
    }
  }

  const plain = async <T>(request: HubRequest<T>, until?: number) =>
    strip(await call(request, until));

  // 반영됐는지 모르는 수정과 삭제. 같은 요청을 다시 보냈을 때 앞선 것이 이미 반영됐는지 가린다.
  const unsure = new Map<string, string>();
  async function repeatable<T>(
    id: string,
    request: HubRequest<T>,
    settled: (error: DocumentHubErrorCode, until: number) => Promise<Outcome<T> | null>,
  ): Promise<HubResult<T>> {
    const mark = JSON.stringify([request.method, request.path, request.body]);
    const again = unsure.get(id) === mark;
    const until = deadline();
    let outcome = await call(request, until);
    if (!outcome.ok && !outcome.unknown && again)
      outcome = (await settled(outcome.error, until)) ?? outcome;
    if (outcome.ok) unsure.delete(id);
    else if (outcome.unknown) unsure.set(id, mark);
    return strip(outcome);
  }

  const listCategories = (until?: number) =>
    plain(
      {
        method: 'GET',
        path: '/categories',
        expected: 200,
        read: (body) => {
          const items = readItems(body, readCategory);
          return items === null ? null : { items };
        },
      },
      until,
    );

  const getDocument = async (id: string, until?: number): Promise<HubResult<HubDocument>> =>
    UUID.test(id)
      ? plain({ method: 'GET', path: `/documents/${id}`, expected: 200, read: readDocument }, until)
      : missing('DOCUMENT_NOT_FOUND');

  async function remove(
    path: string,
    id: string,
    expectedVersion: number,
    gone: 'CATEGORY_NOT_FOUND' | 'DOCUMENT_NOT_FOUND',
  ): Promise<HubResult<null>> {
    if (!UUID.test(id)) return missing(gone);
    const result = await repeatable(
      id,
      {
        method: 'DELETE',
        path: `${path}/${id}?expectedVersion=${expectedVersion}`,
        expected: 204,
        read: () => 'gone' as const,
      },
      // 결과를 모르던 삭제를 다시 보냈는데 없다고 하면 이미 지워진 것이다.
      async (error) => (error === gone ? { ok: true, value: 'gone' } : null),
    );
    return result.ok ? { ok: true, value: null } : result;
  }

  const client: DocumentHubClient = {
    listCategories: () => listCategories(),
    createCategory: (name, idempotencyKey) =>
      plain({
        method: 'POST',
        path: '/categories',
        body: { name },
        idempotencyKey,
        expected: 201,
        read: readCategory,
      }),
    renameCategory: async (id, name, expectedVersion) =>
      UUID.test(id)
        ? repeatable(
            id,
            {
              method: 'PATCH',
              path: `/categories/${id}`,
              body: { name, expectedVersion },
              expected: 200,
              read: readCategory,
            },
            async (error, until) => {
              if (error !== 'VERSION_CONFLICT') return null;
              const listed = await listCategories(until);
              const now = listed.ok ? listed.value.items.find((item) => item.id === id) : undefined;
              return now?.version === expectedVersion + 1 && now.name === name.trim()
                ? { ok: true, value: now }
                : null;
            },
          )
        : missing('CATEGORY_NOT_FOUND'),
    deleteCategory: (id, expectedVersion) =>
      remove('/categories', id, expectedVersion, 'CATEGORY_NOT_FOUND'),
    listDocuments: async ({ categoryId, q, limit, cursor }) => {
      // 없는 카테고리로 고르면 빈 목록이다. 주소에 손으로 적은 이상한 값도 같게 본다.
      if (categoryId !== undefined && !UUID.test(categoryId))
        return { ok: true, value: { items: [], nextCursor: null } };
      const query = new URLSearchParams();
      if (categoryId !== undefined) query.set('categoryId', categoryId);
      if (q?.trim()) query.set('q', q.trim());
      if (limit !== undefined) query.set('limit', String(limit));
      if (cursor !== undefined) query.set('cursor', cursor);
      const text = query.toString();
      return plain({
        method: 'GET',
        path: `/documents${text ? `?${text}` : ''}`,
        expected: 200,
        read: (body) => {
          const items = readItems(body, readSummary);
          const { nextCursor } = fieldsOf(body);
          return items !== null && (nextCursor === null || isText(nextCursor))
            ? { items, nextCursor }
            : null;
        },
      });
    },
    getDocument: (id) => getDocument(id),
    createDocument: ({ title, categoryId, content }, idempotencyKey) =>
      plain({
        method: 'POST',
        path: '/documents',
        // categoryId가 없으면 JSON에서 빠진다. 서버가 '내 문서'에 넣는다(계약 §3.1). null이나 ''를 보내지 않는다.
        body: { title, categoryId, content },
        idempotencyKey,
        expected: 201,
        read: readSummary,
      }),
    updateDocument: async (id, { title, categoryId, content, expectedVersion }) =>
      UUID.test(id)
        ? repeatable(
            id,
            {
              method: 'PATCH',
              path: `/documents/${id}`,
              // 정하지 않은 항목은 JSON에서 빠진다. 보낸 항목만 바뀐다.
              body: { title, categoryId, content, expectedVersion },
              expected: 200,
              read: readSummary,
            },
            async (error, until) => {
              if (error !== 'VERSION_CONFLICT') return null;
              const found = await getDocument(id, until);
              if (!found.ok) return null;
              const now = found.value;
              return now.document.version === expectedVersion + 1 &&
                (title === undefined || now.document.title === title.trim()) &&
                (categoryId === undefined || now.document.categoryId === categoryId) &&
                (content === undefined || now.content === content)
                ? { ok: true, value: now.document }
                : null;
            },
          )
        : missing('DOCUMENT_NOT_FOUND'),
    deleteDocument: (id, expectedVersion) =>
      remove('/documents', id, expectedVersion, 'DOCUMENT_NOT_FOUND'),
    getUsage: () => plain({ method: 'GET', path: '/usage', expected: 200, read: readUsage }),
  };

  return {
    client,
    // 로그아웃과 계정 바뀜을 지켜본다. 끝나면 한 번 알린다. 해제 함수를 돌려준다.
    watch(listener: (reason: EndReason) => void): () => void {
      onEnded = listener;
      const release = auth.subscribe((status) => {
        if (renewing > 0) return;
        if (status === 'signed_out') end('signed_out');
        else currentToken();
      });
      return () => {
        onEnded = null;
        release();
      };
    },
    // 저장 안내 확인 표시의 키(계정 번호의 해시). 계정을 모르거나 연결이 끝났으면 null이다.
    noticeKey(): string | null {
      return account === null || ended ? null : storageNoticeKey(account);
    },
    // 로그인이 풀린 뒤 다른 탭에서 다시 로그인했으면 이 화면을 그대로 이어 간다. 다른 계정이면 끝낸다.
    async resume(): Promise<ResumeResult> {
      if (ended) return 'ended';
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      });
      const restored = await Promise.race([renew(auth.restoreSession), late]);
      clearTimeout(timer);
      if (restored === null) return 'unavailable';
      if (!restored) return auth.getRefreshIssue() === null ? 'signed_out' : 'unavailable';
      if (currentToken() !== null) return 'resumed';
      // 기다리는 사이 끝났으면 화면이 이미 새로 시작했다.
      return ended ? 'ended' : 'signed_out';
    },
  };
}
