// 화면 시안과 시험에만 쓰는 메모리 가짜 구현. 새로고침하면 처음으로 돌아간다. 실제 저장이 아니다.
// 운영 빌드에는 들어가지 않는다(scripts/document-hub-gate.ts가 막는다).
import { DEFAULT_CATEGORY_NAME } from './default-box';
import { byteLength, DOCUMENT_MAX_BYTES } from './limits';
import type {
  Category,
  DocumentHubClient,
  DocumentHubErrorCode,
  DocumentSummary,
  HubDocument,
  HubResult,
} from './types';

const LIMIT_BYTES = 10 * 1024 * 1024;
const CATEGORY_MAX = 30;
const DOCUMENT_MAX = 200;

export const MOCK_SCENARIOS = [
  'normal',
  'empty',
  'near-limit',
  'full',
  'conflict',
  'loading',
  'offline',
  'signed-out',
  'forbidden',
  // 읽기는 되고 쓰기만 멈춘 상태(계약 §12.1 쓰기 중단).
  'writes-paused',
] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

const SEED_CATEGORIES = ['업무', '공부', '여행', '집안일'];
// 서버가 카테고리 없이 저장한 문서를 넣는 기본 문서함(계약 §3.1).
const DEFAULT_BOX = DEFAULT_CATEGORY_NAME;

// [카테고리 순번, 제목, 며칠 전, 저장한 곳, 본문]
const SEED_DOCUMENTS: [number, string, number, 'web' | 'mcp', string][] = [
  [
    0,
    '1월 고객 설문 정리',
    0,
    'mcp',
    `# 한눈에 보기

응답한 **128명** 가운데 가장 많은 의견은 "처음 화면이 어렵다"였어요.

## 자주 나온 의견

- 메뉴 이름이 낯설어요
- 저장했는지 알기 어려워요
- 휴대폰에서 글자가 작아요

## 다음에 할 일

1. 첫 화면의 메뉴 이름을 쉬운 말로 바꾸기
2. 저장이 끝나면 바로 알려 주기
3. 글자 크기 다시 확인하기

자세한 응답은 [설문 결과](https://example.com/survey)에서 볼 수 있어요. 파일 이름은 \`survey-01.csv\`예요.`,
  ],
  [2, '제주 3박 4일 일정', 1, 'mcp', '## 첫째 날\n\n- 공항 도착\n- 동쪽 바닷길 걷기'],
  [0, '주간 회의 메모', 2, 'web', '## 정한 것\n\n- 안내문을 금요일까지 고치기'],
  [1, '영어 이메일에 자주 쓰는 표현', 4, 'mcp', '- **Thank you for your patience.**'],
  [
    1,
    '전기 요금이 계산되는 방법',
    9,
    'mcp',
    `쓴 양이 많을수록 단가가 올라가요. ~~모든 달이 같아요.~~ *여름에는 구간이 달라요.*

## 구간별 예시

| 구간 | 사용량 | 기본요금 | 1kWh 단가 | 여름철 구간 |
| :--- | ---: | ---: | ---: | :---: |
| 1단계 | 200kWh 이하 | 900원 | 120원 | 300kWh 이하 |
| 2단계 | 201~400kWh | 1,600원 | 210원 | 301~450kWh |
| 3단계 | 400kWh 초과 | 7,300원 | 300원 | 450kWh 초과 |

> 이해를 돕는 예시예요. 실제 요금은 고지서를 확인해 주세요.

## 계산해 보기

\`\`\`js
const bill = 900 + 150 * 120;
console.log(bill); // 18,900원
\`\`\`

## 할 일

- [x] 지난달 고지서 찾기
- [ ] 줄일 수 있는 것 적기
  - 대기 전력
  - 냉장고 온도

---

요금표는 [예시 안내](https://example.com/electricity)에서 볼 수 있어요.`,
  ],
  [3, '이사 전에 확인할 것', 16, 'web', '1. 인터넷 옮기기\n2. 주소 바꾸기'],
];

const normalize = (text: string) => text.trim().normalize('NFC').toLowerCase();
const fail = (error: DocumentHubErrorCode) => ({ ok: false, error }) as const;
const ok = <T>(value: T) => ({ ok: true, value }) as const;

const BLOCKED: Partial<Record<MockScenario, DocumentHubErrorCode>> = {
  offline: 'TEMPORARILY_UNAVAILABLE',
  'signed-out': 'UNAUTHENTICATED',
  forbidden: 'DEV_AI_NOT_GRANTED',
};

export function createMockDocumentHub(
  scenario: MockScenario = 'normal',
  delayMs = 0,
): DocumentHubClient {
  const categories = new Map<string, Omit<Category, 'documentCount'>>();
  const documents = new Map<string, HubDocument>();
  const replies = new Map<string, { body: string; result: HubResult<unknown> }>();
  let reservedBytes = 0;
  let conflictPending = scenario === 'conflict';
  let lastTime = 0;
  // 예시 문서와 카테고리는 새로고침해도 번호가 같아야 주소로 다시 열 수 있다. 그 뒤에 만든 것은 무작위다.
  let seeded: number | null = 0;
  const newId = () =>
    seeded === null
      ? crypto.randomUUID()
      : `00000000-0000-4000-8000-${String((seeded += 1)).padStart(12, '0')}`;

  // 같은 순간에 저장해도 최근 수정 순서가 흔들리지 않게 한다.
  const now = () => {
    lastTime = Math.max(Date.now(), lastTime + 1);
    return new Date(lastTime).toISOString();
  };

  function addCategory(name: string, at: string) {
    const id = newId();
    categories.set(id, { id, name, version: 1, createdAt: at, updatedAt: at });
    return id;
  }

  function addDocument(
    draft: { title: string; categoryId: string; content: string },
    source: 'web' | 'mcp',
    at: string,
  ): DocumentSummary {
    const document: DocumentSummary = {
      id: newId(),
      title: draft.title,
      categoryId: draft.categoryId,
      sizeBytes: byteLength(draft.title) + byteLength(draft.content),
      version: 1,
      source,
      createdAt: at,
      updatedAt: at,
    };
    documents.set(document.id, { document, content: draft.content });
    return document;
  }

  const storedBytes = () =>
    [...documents.values()].reduce((sum, item) => sum + item.document.sizeBytes, 0);
  const usedBytes = () => reservedBytes + storedBytes();

  if (scenario !== 'empty') {
    const start = Date.now();
    const ids = SEED_CATEGORIES.map((name) => addCategory(name, new Date(start).toISOString()));
    for (const [category, title, daysAgo, source, content] of SEED_DOCUMENTS)
      addDocument(
        { title, categoryId: ids[category], content },
        source,
        new Date(start - daysAgo * 86_400_000 - 60_000).toISOString(),
      );
    // 예시 글은 짧아서, 사용량 막대를 보려면 이미 쓰고 있는 공간이 더 있다고 친다.
    const share = scenario === 'full' ? 1 : scenario === 'near-limit' ? 0.93 : 0.42;
    reservedBytes = Math.ceil(LIMIT_BYTES * share) - storedBytes();
  }
  seeded = null;

  const withCount = (category: Omit<Category, 'documentCount'>): Category => ({
    ...category,
    documentCount: [...documents.values()].filter((d) => d.document.categoryId === category.id)
      .length,
  });

  function nameError(name: string, selfId?: string): DocumentHubErrorCode | null {
    const length = [...name.trim()].length;
    if (length < 1 || length > 50) return 'INVALID_REQUEST';
    const taken = [...categories.values()].some(
      (c) => c.id !== selfId && normalize(c.name) === normalize(name),
    );
    return taken ? 'CATEGORY_NAME_CONFLICT' : null;
  }

  // 기본 문서함을 찾고, 없으면 만든다. 카테고리 한도에 닿아 만들 수 없으면 null이다(계약 §3.1).
  function defaultBox(): string | null {
    const found = [...categories.values()].find(
      (c) => normalize(c.name) === normalize(DEFAULT_BOX),
    );
    if (found) return found.id;
    if (categories.size >= CATEGORY_MAX) return null;
    return addCategory(DEFAULT_BOX, now());
  }

  function draftError(draft: { title: string; categoryId?: string; content: string }) {
    const length = [...draft.title.trim()].length;
    if (length < 1 || length > 200) return 'INVALID_REQUEST';
    if (draft.categoryId !== undefined && !categories.has(draft.categoryId))
      return 'CATEGORY_NOT_FOUND';
    if (byteLength(draft.content) > DOCUMENT_MAX_BYTES) return 'DOCUMENT_TOO_LARGE';
    return null;
  }

  async function respond<T>(work: () => HubResult<T>): Promise<HubResult<T>> {
    if (scenario === 'loading') return new Promise(() => {});
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    const blocked = BLOCKED[scenario];
    return blocked ? fail(blocked) : work();
  }

  // 같은 키로 다시 보내면 처음 결과를 돌려준다. 내용이 다르면 거부한다.
  function once<T>(key: string, body: unknown, work: () => HubResult<T>): HubResult<T> {
    const text = JSON.stringify(body);
    const saved = replies.get(key);
    if (saved)
      return saved.body === text ? (saved.result as HubResult<T>) : fail('IDEMPOTENCY_KEY_REUSED');
    const result = work();
    if (result.ok) replies.set(key, { body: text, result });
    return result;
  }

  const hub: DocumentHubClient = {
    listCategories: () =>
      respond(() =>
        ok({
          items: [...categories.values()]
            .map(withCount)
            .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
        }),
      ),

    createCategory: (name, key) =>
      respond(() =>
        once(key, { name }, () => {
          const error = nameError(name);
          if (error) return fail(error);
          if (categories.size >= CATEGORY_MAX) return fail('CATEGORY_LIMIT_REACHED');
          return ok(withCount(categories.get(addCategory(name.trim(), now()))!));
        }),
      ),

    renameCategory: (id, name, expectedVersion) =>
      respond(() => {
        const current = categories.get(id);
        if (!current) return fail('CATEGORY_NOT_FOUND');
        if (current.version !== expectedVersion) return fail('VERSION_CONFLICT');
        const error = nameError(name, id);
        if (error) return fail(error);
        const next = {
          ...current,
          name: name.trim(),
          version: current.version + 1,
          updatedAt: now(),
        };
        categories.set(id, next);
        return ok(withCount(next));
      }),

    deleteCategory: (id, expectedVersion) =>
      respond(() => {
        const current = categories.get(id);
        if (!current) return fail('CATEGORY_NOT_FOUND');
        if (current.version !== expectedVersion) return fail('VERSION_CONFLICT');
        if (withCount(current).documentCount > 0) return fail('CATEGORY_NOT_EMPTY');
        categories.delete(id);
        return ok(null);
      }),

    listDocuments: ({ categoryId, q, limit = 20, cursor }) =>
      respond(() => {
        const scope = JSON.stringify([categoryId ?? null, q ?? null]);
        let from = 0;
        if (cursor !== undefined) {
          const split = cursor.indexOf(':');
          from = Number(cursor.slice(0, split));
          if (cursor.slice(split + 1) !== scope || !Number.isInteger(from))
            return fail('INVALID_CURSOR');
        }
        const word = q === undefined ? '' : normalize(q);
        const found = [...documents.values()]
          .map((item) => item.document)
          .filter((d) => categoryId === undefined || d.categoryId === categoryId)
          .filter((d) => normalize(d.title).includes(word))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        const end = from + limit;
        return ok({
          items: found.slice(from, end),
          nextCursor: end < found.length ? `${end}:${scope}` : null,
        });
      }),

    getDocument: (id) =>
      respond(() => {
        const found = documents.get(id);
        return found ? ok(found) : fail('DOCUMENT_NOT_FOUND');
      }),

    createDocument: (draft, key) =>
      respond(() =>
        once(key, draft, () => {
          const error = draftError(draft);
          if (error) return fail(error);
          if (documents.size >= DOCUMENT_MAX) return fail('DOCUMENT_LIMIT_REACHED');
          const title = draft.title.trim();
          if (usedBytes() + byteLength(title) + byteLength(draft.content) > LIMIT_BYTES)
            return fail('STORAGE_QUOTA_EXCEEDED');
          const categoryId = draft.categoryId ?? defaultBox();
          if (categoryId === null) return fail('CATEGORY_LIMIT_REACHED');
          return ok(addDocument({ title, categoryId, content: draft.content }, 'web', now()));
        }),
      ),

    updateDocument: (id, { expectedVersion, ...changes }) =>
      respond(() => {
        const current = documents.get(id);
        if (!current) return fail('DOCUMENT_NOT_FOUND');
        if (conflictPending) {
          // 다른 기기에서 먼저 고친 상황을 한 번 흉내 낸다.
          conflictPending = false;
          const content = `${current.content}\n\n다른 기기에서 덧붙인 문장이에요.`;
          documents.set(id, {
            content,
            document: {
              ...current.document,
              sizeBytes: byteLength(current.document.title) + byteLength(content),
              version: current.document.version + 1,
              updatedAt: now(),
            },
          });
          return fail('VERSION_CONFLICT');
        }
        if (current.document.version !== expectedVersion) return fail('VERSION_CONFLICT');
        const draft = {
          title: (changes.title ?? current.document.title).trim(),
          categoryId: changes.categoryId ?? current.document.categoryId,
          content: changes.content ?? current.content,
        };
        const error = draftError(draft);
        if (error) return fail(error);
        const sizeBytes = byteLength(draft.title) + byteLength(draft.content);
        const growth = sizeBytes - current.document.sizeBytes;
        // 줄이거나 옮기는 일은 공간이 가득 차도 할 수 있다.
        if (growth > 0 && usedBytes() + growth > LIMIT_BYTES) return fail('STORAGE_QUOTA_EXCEEDED');
        const document: DocumentSummary = {
          ...current.document,
          title: draft.title,
          categoryId: draft.categoryId,
          sizeBytes,
          version: current.document.version + 1,
          updatedAt: now(),
        };
        documents.set(id, { document, content: draft.content });
        return ok(document);
      }),

    deleteDocument: (id, expectedVersion) =>
      respond(() => {
        const current = documents.get(id);
        if (!current) return fail('DOCUMENT_NOT_FOUND');
        if (current.document.version !== expectedVersion) return fail('VERSION_CONFLICT');
        documents.delete(id);
        return ok(null);
      }),

    getUsage: () =>
      respond(() => {
        const used = usedBytes();
        return ok({
          usedPercent:
            used >= LIMIT_BYTES ? 100 : Math.min(99, Math.floor((used * 100) / LIMIT_BYTES)),
          state:
            used === 0
              ? 'empty'
              : used >= LIMIT_BYTES
                ? 'full'
                : used >= LIMIT_BYTES * 0.9
                  ? 'near_limit'
                  : 'normal',
          documentCount: documents.size,
          categoryCount: categories.size,
        } as const);
      }),
  };
  // 쓰기 중단: 읽기는 그대로 두고, 쓰기 요청은 저장소에 닿기 전에 거부한다(계약 §12.1).
  if (scenario !== 'writes-paused') return hub;
  const refuse = async () => fail('WRITES_PAUSED');
  return {
    ...hub,
    createCategory: refuse,
    renameCategory: refuse,
    deleteCategory: refuse,
    createDocument: refuse,
    updateDocument: refuse,
    deleteDocument: refuse,
  };
}
