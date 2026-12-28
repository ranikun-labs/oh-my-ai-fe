// 문서 저장(RPL-633). 응답을 못 받은 저장 뒤에 글을 고쳐 다시 저장해도 문서가 두 개가 되거나 내 글과 충돌하지 않게 한다.
//
// - 만들기: 앞 요청을 같은 키와 같은 내용으로 다시 보내 결과를 먼저 안다. 만들어져 있으면 그 문서를 수정한다.
//   카테고리를 고르지 않은 만들기는 categoryId 항목을 빼고 보낸다. 서버가 '내 문서'에 넣고 응답의 categoryId로 알려 준다.
// - 수정: 버전이 어긋나면 서버 글이 내가 앞서 보낸 글인지 보고, 버전까지 맞을 때만 이어 저장한다. 남이 고친 것은 덮어쓰지 않는다.
// - 서버는 만들기 키를 24시간만 기억한다(계약 4.4). 그 뒤에 같은 키를 보내면 하나 더 만들어지므로 키 대신 문서를 찾아 확인한다.
// - WRITES_PAUSED(쓰기 중단)는 이 요청이 반영되지 않았다는 뜻이다. 앞서 같은 키로 보낸 요청의 결과를 모르면 그 불확실함은 남는다.
import { DEFAULT_CATEGORY_NAME } from './default-box';
import { byteLength } from './limits';
import { safely } from './safely';
import type {
  DocumentDraft,
  DocumentHubClient,
  DocumentSummary,
  HubDocument,
  HubResult,
} from './types';

// 서버 기한 24시간보다 짧게 잡아, 보내는 사이 기한이 지나는 일을 막는다.
export const KEY_LIFE_MS = 23 * 60 * 60 * 1000;
// 저장 한 번의 상한. 앞 요청을 확인하고 이어 저장하는 것까지 모두 넣은 시간이다.
const SAVE_TIMEOUT_MS = 20_000;

interface SaverOptions {
  now?: () => number;
  timeoutMs?: number;
}

interface SaveOptions {
  // 충돌한 글을 새 문서로 저장한다.
  asNew?: boolean;
  // 아직 저장을 바라는지. 거짓이 되면 새 쓰기를 시작하지 않는다. 이미 떠난 요청은 되돌리지 못한다.
  wanted?: () => boolean;
}

type Saved = HubResult<DocumentSummary>;

// 이어 저장할 문서. 카테고리는 서버가 알려 준 값을 쓴다(기본 문서함에 만든 글도 여기서 정해진다).
interface Target {
  id: string;
  version: number;
  categoryId: string;
}

// 카테고리까지 같아야 같은 글이다. 생략은 생략끼리만 같다.
const sameDraft = (a: DocumentDraft, b: DocumentDraft) =>
  a.title === b.title && a.categoryId === b.categoryId && a.content === b.content;
// 서버 글이 보낸 글과 같은지. 카테고리를 생략했으면 서버가 정한 카테고리는 따지지 않는다.
const holds = ({ document, content }: HubDocument, draft: DocumentDraft) =>
  document.title === draft.title &&
  content === draft.content &&
  (draft.categoryId === undefined || draft.categoryId === document.categoryId);

export function createDocumentSaver(
  client: DocumentHubClient,
  current: HubDocument | null,
  { now = Date.now, timeoutMs = SAVE_TIMEOUT_MS }: SaverOptions = {},
) {
  let target: Target | null = current && {
    id: current.document.id,
    version: current.document.version,
    categoryId: current.document.categoryId,
  };
  // 결과를 모르는 만들기.
  let creating: { draft: DocumentDraft; key: string; at: number } | null = null;
  // 결과를 모르는 수정. 같은 버전으로 여러 번 보냈을 수 있다. 그중 하나만 반영된다.
  let updating: DocumentDraft[] = [];
  let round = 0;

  async function create(draft: DocumentDraft, alive: () => boolean): Promise<Saved> {
    const mine = { draft, key: crypto.randomUUID(), at: now() };
    // 답을 못 받을 수 있으므로 보내기 전에 적어 둔다.
    creating = mine;
    const made = await safely(() => client.createDocument(mine.draft, mine.key));
    // 쓰기 중단은 반영되지 않은 것이 확실하므로 이 요청은 더 기다릴 것이 없다.
    if (alive() && (made.ok || made.error !== 'TEMPORARILY_UNAVAILABLE')) creating = null;
    return made;
  }

  // 카테고리를 고르지 않은 글의 자리: 서버가 넣는 '내 문서'가 하나뿐일 때만 그 안에서 찾는다.
  async function homeOf(): Promise<HubResult<string>> {
    const listed = await safely(() => client.listCategories());
    if (!listed.ok) return listed;
    const boxes = listed.value.items.filter((item) => item.name === DEFAULT_CATEGORY_NAME);
    return boxes.length === 1
      ? { ok: true, value: boxes[0].id }
      : { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
  }

  // 기한이 지난 키 대신 제목, 크기, 내용이 모두 같은 문서를 찾는다. 없으면 만들어지지 않은 것이다.
  // 후보가 둘 이상이거나 자리를 모르면 어느 것이 내 글인지 모르므로 '모름'으로 둔다. 새로 만들지 않는다.
  async function find(draft: DocumentDraft, since: number, alive: () => boolean): Promise<Saved> {
    const bytes = byteLength(draft.title) + byteLength(draft.content);
    const place = draft.categoryId === undefined ? await homeOf() : null;
    if (place !== null && !place.ok) return place;
    const where = draft.categoryId ?? (place as { value: string }).value;
    const hits: DocumentSummary[] = [];
    let cursor: string | undefined;
    do {
      const from = cursor;
      const listed = await safely(() =>
        // 찾기 말은 100자까지다.
        client.listDocuments({
          q: [...draft.title].slice(0, 50).join(''),
          limit: 50,
          cursor: from,
        }),
      );
      if (!listed.ok) return listed;
      for (const item of listed.value.items) {
        // 두 기기의 시계가 조금 달라도 되게 한 시간 여유를 둔다.
        // 이 화면이 보낸 글만, 같은 카테고리(고르지 않았으면 '내 문서') 안에서 찾는다. 다른 곳의 같은 글은 내 것이 아니다.
        if (item.source !== 'web' || item.categoryId !== where) continue;
        if (item.title !== draft.title || item.sizeBytes !== bytes) continue;
        if (Date.parse(item.createdAt) < since - 3_600_000) continue;
        const found = await safely(() => client.getDocument(item.id));
        if (!found.ok && found.error !== 'DOCUMENT_NOT_FOUND') return found;
        if (found.ok && holds(found.value, draft)) hits.push(item);
      }
      cursor = listed.value.nextCursor ?? undefined;
    } while (cursor !== undefined && alive());
    if (hits.length === 1) return { ok: true, value: hits[0] };
    if (hits.length > 1) return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
    return { ok: false, error: 'DOCUMENT_NOT_FOUND' };
  }

  // 결과를 모르는 만들기를 먼저 확인한다. 값이 있으면 그것이 이번 저장의 결과이고, null이면 이어서 저장한다.
  async function settleCreate(draft: DocumentDraft, alive: () => boolean): Promise<Saved | null> {
    if (creating === null) return null;
    const { draft: before, key, at } = creating;
    const age = now() - at;
    const fresh = age >= 0 && age < KEY_LIFE_MS;
    const made = fresh
      ? await safely(() => client.createDocument(before, key))
      : await find(before, at, alive);
    if (!alive()) return made;
    if (made.ok) {
      creating = null;
      updating = [];
      // 만든 그대로의 버전에서 이어 간다. 그사이 남이 고쳤으면 충돌로 드러난다.
      target = { id: made.value.id, version: 1, categoryId: made.value.categoryId };
      return sameDraft(before, draft) ? made : null;
    }
    const { error } = made;
    if (
      error === 'TEMPORARILY_UNAVAILABLE' ||
      // 이번 재전송은 반영되지 않았지만, 앞선 같은 키 요청의 결과는 아직 모른다. 그래서 확인 상태를 지우지 않는다.
      error === 'WRITES_PAUSED' ||
      error === 'UNAUTHENTICATED' ||
      error === 'RATE_LIMITED' ||
      error === 'DEV_AI_NOT_GRANTED' ||
      error === 'DOCUMENT_HUB_CLOSED'
    )
      return made;
    // 만들어지지 않았거나 이미 지워진 것이 확실하다. 같은 글이 거절된 것이면 까닭을 그대로 알린다.
    creating = null;
    return sameDraft(before, draft) && error !== 'DOCUMENT_NOT_FOUND' ? made : null;
  }

  async function update(draft: DocumentDraft, alive: () => boolean): Promise<Saved> {
    const { id, version } = target!;
    const earlier = updating;
    updating = [...earlier, draft];
    const saved = await safely(() =>
      client.updateDocument(id, { ...draft, expectedVersion: version }),
    );
    if (!alive()) return saved;
    if (saved.ok) {
      updating = [];
      target = { id, version: saved.value.version, categoryId: saved.value.categoryId };
      return saved;
    }
    if (saved.error === 'TEMPORARILY_UNAVAILABLE') return saved;
    updating = earlier;
    if (saved.error !== 'VERSION_CONFLICT' || earlier.length === 0) return saved;
    const found = await safely(() => client.getDocument(id));
    if (!alive() || !found.ok) return found.ok ? saved : found;
    updating = [];
    const { document } = found.value;
    // 버전이 딱 하나 올랐고 내용이 내가 보낸 것이면 앞 요청이 반영된 것이다.
    const mine = earlier.find((before) => holds(found.value, before));
    if (document.version !== version + 1 || mine === undefined) return saved;
    target = { id, version: document.version, categoryId: document.categoryId };
    return sameDraft(mine, draft) ? { ok: true, value: document } : update(draft, alive);
  }

  async function run(input: DocumentDraft, { asNew = false }: SaveOptions, alive: () => boolean) {
    // 서버도 제목의 앞뒤 빈칸을 뺀다. 견줄 때 어긋나지 않게 먼저 맞춘다.
    // 카테고리를 고르지 않았으면 categoryId 항목을 아예 두지 않는다(null·빈 문자열을 보내지 않는다).
    const draft: DocumentDraft = {
      title: input.title.trim(),
      content: input.content,
      ...(input.categoryId === undefined ? {} : { categoryId: input.categoryId }),
    };
    const settled = await settleCreate(draft, alive);
    if (settled !== null || !alive())
      return settled ?? ({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' } as Saved);
    // 새 문서로 저장하다 확인된 것이면 그 문서를 이어 고친다.
    const at = target;
    if (at === null || (asNew && at.id === current?.document.id)) {
      const made = await create(draft, alive);
      if (made.ok && alive())
        target = {
          id: made.value.id,
          version: made.value.version,
          categoryId: made.value.categoryId,
        };
      return made;
    }
    // 카테고리를 바꾸지 않았으면(항목이 없으면) 서버가 정한 카테고리를 그대로 둔다. 바꿨을 때만 보낸다.
    return update(draft, alive);
  }

  return {
    async save(draft: DocumentDraft, options: SaveOptions = {}): Promise<Saved> {
      round += 1;
      const mine = round;
      let late = false;
      const alive = () => !late && mine === round && (options.wanted?.() ?? true);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cut = new Promise<Saved>((resolve) => {
        timer = setTimeout(() => {
          late = true;
          resolve({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
        }, timeoutMs);
      });
      const result = await Promise.race([run(draft, options, alive), cut]);
      clearTimeout(timer);
      return result;
    },
    // 보낸 글이 저장됐는지 아직 모르는지.
    unsure: () => creating !== null || updating.length > 0,
    // 지금 이어 저장하고 있는 문서. 새 문서가 이미 만들어진 것을 알았으면 그 문서다.
    documentId: () => target?.id,
  };
}
