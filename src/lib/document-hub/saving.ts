// 문서 저장(RPL-633). 응답을 못 받은 저장 뒤에 글을 고쳐 다시 저장해도 문서가 두 개가 되거나 내 글과 충돌하지 않게 한다.
//
// - 만들기: 앞 요청을 같은 키와 같은 내용으로 다시 보내 결과를 먼저 안다. 만들어져 있으면 그 문서를 수정한다.
// - 수정: 버전이 어긋나면 서버 글이 내가 앞서 보낸 글인지 보고, 버전까지 맞을 때만 이어 저장한다. 남이 고친 것은 덮어쓰지 않는다.
// - 서버는 만들기 키를 24시간만 기억한다(계약 4.4). 그 뒤에 같은 키를 보내면 하나 더 만들어지므로 키 대신 문서를 찾아 확인한다.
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
  // 넣을 카테고리를 먼저 마련한다. 이 시간도 저장의 상한에 든다.
  category?: () => Promise<HubResult<string>>;
  // 아직 저장을 바라는지. 거짓이 되면 새 쓰기를 시작하지 않는다. 이미 떠난 요청은 되돌리지 못한다.
  wanted?: () => boolean;
}

type Saved = HubResult<DocumentSummary>;

const sameDraft = (a: DocumentDraft, b: DocumentDraft) =>
  a.title === b.title && a.categoryId === b.categoryId && a.content === b.content;
const holds = ({ document, content }: HubDocument, draft: DocumentDraft) =>
  sameDraft({ title: document.title, categoryId: document.categoryId, content }, draft);

export function createDocumentSaver(
  client: DocumentHubClient,
  current: HubDocument | null,
  { now = Date.now, timeoutMs = SAVE_TIMEOUT_MS }: SaverOptions = {},
) {
  let target = current && { id: current.document.id, version: current.document.version };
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
    if (alive() && (made.ok || made.error !== 'TEMPORARILY_UNAVAILABLE')) creating = null;
    return made;
  }

  // 기한이 지난 키 대신 제목, 크기, 내용이 모두 같은 문서를 찾는다. 없으면 만들어지지 않은 것이다.
  async function find(draft: DocumentDraft, since: number, alive: () => boolean): Promise<Saved> {
    const bytes = byteLength(draft.title) + byteLength(draft.content);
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
        // 이 화면이 보낸 글만 찾는다. AI가 저장한 같은 글은 내 것이 아니다.
        if (item.source !== 'web') continue;
        if (item.title !== draft.title || item.sizeBytes !== bytes) continue;
        if (Date.parse(item.createdAt) < since - 3_600_000) continue;
        const found = await safely(() => client.getDocument(item.id));
        if (!found.ok && found.error !== 'DOCUMENT_NOT_FOUND') return found;
        if (found.ok && holds(found.value, draft)) return { ok: true, value: item };
      }
      cursor = listed.value.nextCursor ?? undefined;
    } while (cursor !== undefined && alive());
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
      target = { id: made.value.id, version: 1 };
      return sameDraft(before, draft) ? made : null;
    }
    const { error } = made;
    if (
      error === 'TEMPORARILY_UNAVAILABLE' ||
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
      target = { id, version: saved.value.version };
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
    target = { id, version: document.version };
    return sameDraft(mine, draft) ? { ok: true, value: document } : update(draft, alive);
  }

  async function run(
    input: DocumentDraft,
    { asNew = false, category }: SaveOptions,
    alive: () => boolean,
  ): Promise<Saved> {
    const ready = category ? await category() : ({ ok: true, value: input.categoryId } as const);
    if (!ready.ok) return ready;
    if (!alive()) return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
    // 서버도 제목의 앞뒤 빈칸을 뺀다. 견줄 때 어긋나지 않게 먼저 맞춘다.
    const draft = { ...input, categoryId: ready.value, title: input.title.trim() };
    const settled = await settleCreate(draft, alive);
    if (settled !== null || !alive())
      return settled ?? { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
    // 새 문서로 저장하다 확인된 것이면 그 문서를 이어 고친다.
    if (target === null || (asNew && target.id === current?.document.id)) {
      const made = await create(draft, alive);
      if (made.ok && alive()) target = { id: made.value.id, version: made.value.version };
      return made;
    }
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
