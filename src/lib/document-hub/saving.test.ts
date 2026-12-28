import { createMockDocumentHub } from './mock';
import { createDocumentSaver, KEY_LIFE_MS } from './saving';
import type { DocumentHubClient, DocumentHubErrorCode, HubDocument } from './types';

// 가짜 자료 앞에 '응답을 잃는 연결'을 둔다. 반영은 됐는데 답만 못 받는 경우와, 닿지도 못한 경우를 나눈다.
type Loss = 'after' | 'before' | DocumentHubErrorCode;

async function start({ existing = false }: { existing?: boolean } = {}) {
  const real = createMockDocumentHub('empty');
  const made = await real.createCategory('업무', 'c');
  if (!made.ok) throw new Error('not created');
  const categoryId = made.value.id;
  const losses: Loss[] = [];
  const sent: string[] = [];
  const keys: string[] = [];
  let clock = 1_000_000;
  // 24시간이 지나면 서버가 키를 잊는다.
  const remembered = new Map<string, number>();
  const serverKey = (key: string) => {
    const at = remembered.get(key);
    if (at === undefined || clock - at >= 24 * 3_600_000) remembered.set(key, clock);
    return `${key}@${remembered.get(key)}`;
  };
  async function through<T>(name: string, work: () => Promise<T>) {
    sent.push(name);
    const loss = losses.shift();
    if (loss === 'before') return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' } as const;
    if (loss !== undefined && loss !== 'after') return { ok: false, error: loss } as const;
    const result = await work();
    return loss === 'after' ? ({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' } as const) : result;
  }
  const client: DocumentHubClient = {
    ...real,
    createDocument: (draft, key) => {
      keys.push(key);
      return through('create', () => real.createDocument(draft, serverKey(key)));
    },
    updateDocument: (id, change) => through('update', () => real.updateDocument(id, change)),
    getDocument: (id) => through('get', () => real.getDocument(id)),
  };
  const draft = (content: string, title = '제목') => ({ title, categoryId, content });
  let current: HubDocument | null = null;
  if (existing) {
    const saved = await real.createDocument(draft('처음 글'), 'first');
    if (!saved.ok) throw new Error('not created');
    current = { document: saved.value, content: '처음 글' };
  }
  const saver = createDocumentSaver(client, current, { now: () => clock });
  const all = async () => {
    const listed = await real.listDocuments({ limit: 50 });
    if (!listed.ok) throw new Error('not listed');
    const read = await Promise.all(listed.value.items.map((item) => real.getDocument(item.id)));
    return read.map((item) => (item.ok ? item.value.content : null));
  };
  return {
    real,
    saver,
    losses,
    sent,
    keys,
    draft,
    current,
    all,
    pass: (ms: number) => (clock += ms),
  };
}

const unknown = { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };

describe('응답을 못 받은 새 문서', () => {
  it('저장됐는데 답만 잃었으면, 고친 글을 그 문서에 이어 저장한다', async () => {
    const { saver, losses, keys, sent, draft, all } = await start();
    losses.push('after');
    expect(await saver.save(draft('첫 글'))).toMatchObject(unknown);
    expect(saver.unsure()).toBe(true);
    expect(await saver.save(draft('고친 글'))).toMatchObject({ ok: true, value: { version: 2 } });
    expect(await all()).toEqual(['고친 글']);
    expect(keys[1]).toBe(keys[0]);
    expect(sent).toEqual(['create', 'create', 'update']);
    expect(saver.unsure()).toBe(false);
  });

  it('닿지 못했으면 앞 글을 같은 키로 만든 뒤 고친 글로 바꾼다', async () => {
    const { saver, losses, draft, all } = await start();
    losses.push('before');
    await saver.save(draft('첫 글'));
    expect((await saver.save(draft('고친 글'))).ok).toBe(true);
    expect(await all()).toEqual(['고친 글']);
  });

  it('확인하는 요청도 답이 없으면 계속 모르는 것으로 두고, 그 뒤에도 하나만 남긴다', async () => {
    const { saver, losses, draft, all } = await start();
    losses.push('after', 'after', undefined as never, 'after');
    await saver.save(draft('하나'));
    expect(await saver.save(draft('둘'))).toMatchObject(unknown);
    // 확인은 됐지만 이어 저장한 것의 답을 잃었다.
    expect(await saver.save(draft('셋'))).toMatchObject(unknown);
    expect(saver.unsure()).toBe(true);
    expect((await saver.save(draft('넷'))).ok).toBe(true);
    expect(await all()).toEqual(['넷']);
  });

  it('확인하는 동안 로그인이 풀려도 앞 요청을 잊지 않는다', async () => {
    const { saver, losses, draft, all } = await start();
    losses.push('after', 'UNAUTHENTICATED');
    await saver.save(draft('첫 글'));
    expect(await saver.save(draft('고친 글'))).toMatchObject({ error: 'UNAUTHENTICATED' });
    expect(saver.unsure()).toBe(true);
    await saver.save(draft('고친 글'));
    expect(await all()).toEqual(['고친 글']);
  });

  it('앞 요청이 용량 때문에 거절된 것이 확실해지면 줄인 글을 새로 만든다', async () => {
    const { saver, losses, keys, draft, all } = await start();
    losses.push('before', 'STORAGE_QUOTA_EXCEEDED');
    await saver.save(draft('긴 글'));
    expect((await saver.save(draft('줄인 글'))).ok).toBe(true);
    expect(keys[2]).not.toBe(keys[0]);
    expect(await all()).toEqual(['줄인 글']);
  });

  it('그사이 다른 곳에서 그 문서를 고쳤으면 덮어쓰지 않는다', async () => {
    const { real, saver, losses, draft, all } = await start();
    losses.push('after');
    await saver.save(draft('첫 글'));
    const listed = await real.listDocuments({});
    const made = listed.ok ? listed.value.items[0] : undefined;
    await real.updateDocument(made!.id, { content: '다른 곳의 글', expectedVersion: 1 });
    expect(await saver.save(draft('고친 글'))).toMatchObject({ error: 'VERSION_CONFLICT' });
    expect(saver.documentId()).toBe(made!.id);
    expect(await all()).toEqual(['다른 곳의 글']);
  });

  it.each(['after', 'before'] as const)(
    '서버가 키를 잊을 만큼 지났으면 키 대신 문서를 찾아 확인한다: %s',
    async (loss) => {
      const { saver, losses, keys, draft, all, pass } = await start();
      losses.push(loss);
      await saver.save(draft('첫 글'));
      pass(KEY_LIFE_MS + 3_600_000);
      expect((await saver.save(draft('고친 글'))).ok).toBe(true);
      expect(await all()).toEqual(['고친 글']);
      expect(keys.filter((key) => key === keys[0])).toHaveLength(1);
    },
  );
});

it('저장을 시작하기 전에 떠났으면 문서를 만들지 않는다', async () => {
  const { saver, sent, draft } = await start();
  const result = await saver.save(draft('버린 글'), { wanted: () => false });
  expect(result.ok).toBe(false);
  expect(sent).toEqual([]);
  expect(saver.unsure()).toBe(false);
});

// 고르지 않은 새 글은 categoryId 항목 없이 보내고, 서버가 정한 카테고리를 응답으로 받는다(계약 §3.1).
describe('카테고리를 고르지 않은 새 문서', () => {
  const bare = (content: string) => ({ title: '제목', content }) as const;

  it('categoryId 항목을 보내지 않고, 서버가 넣은 기본 문서함에 저장된다', async () => {
    const { real, all } = await start();
    const bodies: object[] = [];
    const client: DocumentHubClient = {
      ...real,
      createDocument: (draft, key) => {
        bodies.push(draft);
        return real.createDocument(draft, key);
      },
    };
    await createDocumentSaver(client, null).save(bare('글'));
    expect(bodies[0]).not.toHaveProperty('categoryId');
    expect(await all()).toEqual(['글']);
  });

  it('결과를 모르면 같은 키와 같은 본문(categoryId 없음)으로 다시 보낸다', async () => {
    const real = createMockDocumentHub('empty');
    const bodies: object[] = [];
    const keys: string[] = [];
    let lost = true;
    const client: DocumentHubClient = {
      ...real,
      createDocument: async (draft, key) => {
        bodies.push(draft);
        keys.push(key);
        const result = await real.createDocument(draft, key);
        // 반영은 됐는데 답만 잃는다.
        if (lost) {
          lost = false;
          return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
        }
        return result;
      },
    };
    const saver = createDocumentSaver(client, null);
    expect(await saver.save(bare('첫 글'))).toMatchObject(unknown);
    expect((await saver.save(bare('첫 글'))).ok).toBe(true);
    expect(keys[1]).toBe(keys[0]);
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[0]).not.toHaveProperty('categoryId');
    expect(await real.listDocuments({})).toMatchObject({ value: { items: [{}] } });
  });

  it('만든 뒤 고쳐도 카테고리를 바꾸지 않았으면 categoryId를 보내지 않는다', async () => {
    const real = createMockDocumentHub('empty');
    const updates: Parameters<DocumentHubClient['updateDocument']>[1][] = [];
    const client: DocumentHubClient = {
      ...real,
      updateDocument: (id, change) => {
        updates.push(change);
        return real.updateDocument(id, change);
      },
    };
    const s = createDocumentSaver(client, null);
    expect((await s.save(bare('첫 글'))).ok).toBe(true);
    expect(await s.save(bare('고친 글'))).toMatchObject({ ok: true, value: { version: 2 } });
    expect(updates).toEqual([{ title: '제목', content: '고친 글', expectedVersion: 1 }]);
  });
});

// 재전송 기한이 지난 뒤 찾기: 고르지 않은 글은 '내 문서' 안의 같은 글만 내 글로 본다.
describe('기한이 지난 뒤 찾기(고르지 않은 글)', () => {
  const bare = { title: '제목', content: '글' };
  // 첫 만들기는 반영되지 않고 답만 잃은 것처럼 두고, 기한을 넘긴 뒤 같은 글을 다시 저장한다.
  async function lostThenStale(real: ReturnType<typeof createMockDocumentHub>) {
    let clock = Date.now();
    let sent = 0;
    const client: DocumentHubClient = {
      ...real,
      createDocument: async (draft, key) => {
        sent += 1;
        if (sent === 1) return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
        return real.createDocument(draft, key);
      },
    };
    const saver = createDocumentSaver(client, null, { now: () => clock });
    expect(await saver.save(bare)).toMatchObject(unknown);
    clock += KEY_LIFE_MS + 1_000;
    return { saver, sent: () => sent };
  }

  // 다른 카테고리에 같은 글이 있으면 그것이 내 글인지 알 수 없다. 새로 만들지 않고 모름으로 둔다.
  it('같은 글이 다른 카테고리에만 있으면 내 글로 짝짓지 않고 모름으로 둔다', async () => {
    const real = createMockDocumentHub('empty');
    const work = await real.createCategory('업무', 'w');
    if (!work.ok) throw new Error('no category');
    await real.createCategory('내 문서', 'b');
    await real.createDocument({ ...bare, categoryId: work.value.id }, 'other');
    const { saver, sent } = await lostThenStale(real);
    expect(await saver.save(bare)).toMatchObject(unknown);
    expect(sent()).toBe(1);
    expect(saver.unsure()).toBe(true);
  });

  // 0개면 저장되지 않은 것이다. '내 문서'가 없어도 새로 만든다.
  it('같은 글이 어디에도 없으면 저장되지 않은 것으로 보고 새로 만든다', async () => {
    const real = createMockDocumentHub('empty');
    const { saver, sent } = await lostThenStale(real);
    const saved = await saver.save(bare);
    expect(saved).toMatchObject({ ok: true });
    expect(sent()).toBe(2);
  });

  it('내 문서가 없으면 새로 저장하지 않고 저장됐는지 모른다고 둔다', async () => {
    const real = createMockDocumentHub('empty');
    const work = await real.createCategory('업무', 'w');
    if (!work.ok) throw new Error('no category');
    await real.createDocument({ ...bare, categoryId: work.value.id }, 'other');
    const { saver, sent } = await lostThenStale(real);
    expect(await saver.save(bare)).toMatchObject(unknown);
    expect(sent()).toBe(1);
    expect(saver.unsure()).toBe(true);
  });

  it('같은 글이 내 문서에 둘이면 어느 것이 내 글인지 모르므로 모름으로 둔다', async () => {
    const real = createMockDocumentHub('empty');
    await real.createCategory('내 문서', 'b');
    await real.createDocument(bare, 'x1');
    await real.createDocument(bare, 'x2');
    const { saver, sent } = await lostThenStale(real);
    expect(await saver.save(bare)).toMatchObject(unknown);
    expect(sent()).toBe(1);
    expect(saver.unsure()).toBe(true);
  });
});

describe('쓰기 중단(WRITES_PAUSED)', () => {
  it('반영되지 않았으니 저장됐는지 모른다는 표시를 남기지 않는다', async () => {
    const { saver, losses, draft, all } = await start();
    losses.push('WRITES_PAUSED');
    expect(await saver.save(draft('첫 글'))).toEqual({ ok: false, error: 'WRITES_PAUSED' });
    expect(saver.unsure()).toBe(false);
    expect((await saver.save(draft('첫 글'))).ok).toBe(true);
    expect(await all()).toEqual(['첫 글']);
  });

  it('앞선 같은 키 요청의 결과를 모르면 불확실함을 지우지 않는다', async () => {
    const { saver, losses, draft, all } = await start();
    losses.push('after', 'WRITES_PAUSED');
    await saver.save(draft('첫 글'));
    expect(await saver.save(draft('고친 글'))).toEqual({ ok: false, error: 'WRITES_PAUSED' });
    expect(saver.unsure()).toBe(true);
    expect((await saver.save(draft('고친 글'))).ok).toBe(true);
    expect(await all()).toEqual(['고친 글']);
  });

  it('수정이 멈춰도 앞선 수정의 불확실함은 그대로 둔다', async () => {
    const { saver, losses, draft, all } = await start({ existing: true });
    losses.push('after', 'WRITES_PAUSED');
    await saver.save(draft('둘째 글'));
    expect(await saver.save(draft('셋째 글'))).toEqual({ ok: false, error: 'WRITES_PAUSED' });
    expect(saver.unsure()).toBe(true);
    expect((await saver.save(draft('셋째 글'))).ok).toBe(true);
    expect(await all()).toEqual(['셋째 글']);
  });
});

it('AI가 저장한 같은 글을 내가 보낸 것으로 보지 않는다', async () => {
  const { real, draft } = await start();
  let clock = Date.now();
  const listDocuments: DocumentHubClient['listDocuments'] = async (query) => {
    const listed = await real.listDocuments(query);
    if (!listed.ok) return listed;
    const items = listed.value.items.map((item) => ({ ...item, source: 'mcp' as const }));
    return { ok: true, value: { ...listed.value, items } };
  };
  await real.createDocument(draft('같은 글'), 'ai');
  let lost = true;
  const saver = createDocumentSaver(
    {
      ...real,
      listDocuments,
      createDocument: async (...args) => {
        if (!lost) return real.createDocument(...args);
        lost = false;
        return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
      },
    },
    null,
    { now: () => clock },
  );
  await saver.save(draft('같은 글'));
  clock += KEY_LIFE_MS;
  expect((await saver.save(draft('고친 글'))).ok).toBe(true);
  const listed = await real.listDocuments({ limit: 50 });
  expect(listed.ok && listed.value.items).toHaveLength(2);
});

describe('응답을 못 받은 수정', () => {
  it('저장됐는데 답만 잃었으면, 고친 글을 새 버전으로 이어 저장한다', async () => {
    const { saver, losses, draft, all } = await start({ existing: true });
    losses.push('after');
    await saver.save(draft('둘째 글'));
    expect(saver.unsure()).toBe(true);
    expect(await saver.save(draft('셋째 글'))).toMatchObject({ ok: true, value: { version: 3 } });
    expect(await all()).toEqual(['셋째 글']);
  });

  it('같은 글을 다시 저장하면 한 번 더 쓰지 않고 저장된 것으로 본다', async () => {
    const { saver, losses, sent, draft } = await start({ existing: true });
    losses.push('after');
    await saver.save(draft('둘째 글'));
    expect(await saver.save(draft('둘째 글'))).toMatchObject({ ok: true, value: { version: 2 } });
    expect(sent).toEqual(['update', 'update', 'get']);
  });

  it('두 번 잃어도 어느 것이 반영됐는지 가려 이어 저장한다', async () => {
    const { saver, losses, draft, all } = await start({ existing: true });
    losses.push('before', 'after');
    await saver.save(draft('둘'));
    await saver.save(draft('셋'));
    expect((await saver.save(draft('넷'))).ok).toBe(true);
    expect(await all()).toEqual(['넷']);
  });

  it.each([
    ['다른 글', 1],
    ['내가 보낸 글과 같지만 버전이 더 나감', 2],
  ])('다른 기기가 고친 것은 덮어쓰지 않는다: %s', async (_, edits) => {
    const { real, saver, losses, draft, current, all } = await start({ existing: true });
    losses.push('before');
    await saver.save(draft('내 글'));
    const id = current!.document.id;
    await real.updateDocument(id, { content: '남의 글', expectedVersion: 1 });
    if (edits === 2) await real.updateDocument(id, { content: '내 글', expectedVersion: 2 });
    expect(await saver.save(draft('고친 글'))).toMatchObject({ error: 'VERSION_CONFLICT' });
    expect(await all()).toEqual([edits === 2 ? '내 글' : '남의 글']);
  });

  it('잃은 요청이 없으면 충돌을 그대로 알린다', async () => {
    const { real, saver, sent, draft, current } = await start({ existing: true });
    await real.updateDocument(current!.document.id, { content: '내 글', expectedVersion: 1 });
    expect(await saver.save(draft('내 글'))).toMatchObject({ error: 'VERSION_CONFLICT' });
    expect(sent).toEqual(['update']);
  });
});

it('확인까지 합쳐 한 번의 저장에는 상한이 하나다', async () => {
  const { real, draft } = await start();
  let calls = 0;
  const slow: DocumentHubClient = {
    ...real,
    createDocument: async (...args) => {
      calls += 1;
      const result = await real.createDocument(...args);
      if (calls === 1) return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
      return result;
    },
    updateDocument: () => {
      calls += 1;
      return new Promise(() => {});
    },
  };
  const saver = createDocumentSaver(slow, null, { timeoutMs: 30 });
  await saver.save(draft('첫 글'));
  const started = Date.now();
  expect(await saver.save(draft('고친 글'))).toMatchObject(unknown);
  expect(Date.now() - started).toBeLessThan(500);
  expect(saver.unsure()).toBe(true);
  expect(calls).toBe(3);
});

// 검수 재현 순서(P1·P2·P3)를 그대로 옮긴 회귀 시험.
describe('검수 재현 순서', () => {
  // 첫 만들기는 반영되고 답만 잃는다.
  const loseFirst = (real: ReturnType<typeof createMockDocumentHub>): DocumentHubClient => {
    let n = 0;
    return {
      ...real,
      createDocument: async (draft, key) => {
        const result = await real.createDocument(draft, key);
        return n++ === 0 ? { ok: false, error: 'TEMPORARILY_UNAVAILABLE' } : result;
      },
    };
  };

  it('P1: 앞 요청에 카테고리가 있었고 이번에 없으면 성공으로 끝내지 않는다', async () => {
    const real = createMockDocumentHub('empty');
    const a = await real.createCategory('A', 'a');
    if (!a.ok) throw new Error('no category');
    const saver = createDocumentSaver(loseFirst(real), null);
    await saver.save({ title: 't', content: 'c', categoryId: a.value.id });
    const again = await saver.save({ title: 't', content: 'c' });
    expect(again.ok).toBe(false);
    expect(saver.unsure()).toBe(true);
    // 고른 카테고리로 다시 저장하면 그 문서가 확정된다.
    const kept = await saver.save({ title: 't', content: 'c', categoryId: a.value.id });
    expect(kept).toMatchObject({ ok: true, value: { categoryId: a.value.id } });
  });

  it('P2: 내 문서 이름이 바뀌어 다른 카테고리에 글이 있으면 모름으로 두고 새로 만들지 않는다', async () => {
    const real = createMockDocumentHub('empty');
    let clock = Date.now();
    const saver = createDocumentSaver(loseFirst(real), null, { now: () => clock });
    await saver.save({ title: 't', content: 'c' });
    const listed = await real.listCategories();
    const box = listed.ok ? listed.value.items[0] : null;
    if (box === null) throw new Error('no box');
    await real.renameCategory(box.id, '일기', box.version);
    clock += KEY_LIFE_MS + 1;
    expect((await saver.save({ title: 't', content: 'c' })).ok).toBe(false);
    await real.createDocument({ title: 'other', content: 'x' }, 'z');
    expect((await saver.save({ title: 't', content: 'c' })).ok).toBe(false);
    const all = await real.listDocuments({});
    expect(all.ok && all.value.items.filter((d) => d.title === 't')).toHaveLength(1);
  });

  it('P3: 아무 데도 없었으면 새로 만들고, 그다음 카테고리를 고르면 그 카테고리로 옮긴다', async () => {
    const real = createMockDocumentHub('empty');
    let clock = Date.now();
    const a = await real.createCategory('A', 'a');
    if (!a.ok) throw new Error('no category');
    const never = { ...real, createDocument: lostOnce(real) };
    const saver = createDocumentSaver(never, null, { now: () => clock });
    expect(await saver.save({ title: 't', content: 'c' })).toMatchObject(unknown);
    clock += KEY_LIFE_MS + 1;
    expect((await saver.save({ title: 't', content: 'c' })).ok).toBe(true);
    const moved = await saver.save({ title: 't', content: 'c', categoryId: a.value.id });
    expect(moved).toMatchObject({ ok: true, value: { categoryId: a.value.id } });
  });
});

// 처음 한 번만 답을 주지 않는 만들기(반영하지 않음).
function lostOnce(
  real: ReturnType<typeof createMockDocumentHub>,
): DocumentHubClient['createDocument'] {
  let n = 0;
  return (draft, key) =>
    n++ === 0
      ? Promise.resolve({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' })
      : real.createDocument(draft, key);
}

describe('충돌한 글을 새 문서로 저장', () => {
  // 새 글을 저장했는데 답을 잃고, 다시 저장해 그 글을 이어받은 뒤 다른 곳에서 고쳐져 충돌이 난 상황을 만든다.
  async function conflicted() {
    const env = await start();
    const { real, saver, losses, draft } = env;
    losses.push('after');
    await saver.save(draft('첫 글'));
    expect(await saver.save(draft('첫 글'))).toMatchObject({ ok: true });
    const listed = await real.listDocuments({});
    const original = listed.ok ? listed.value.items[0] : undefined;
    if (!original) throw new Error('not saved');
    await real.updateDocument(original.id, { content: '다른 곳의 글', expectedVersion: 1 });
    expect(await saver.save(draft('고친 글'))).toMatchObject({ error: 'VERSION_CONFLICT' });
    return { ...env, original };
  }

  it('충돌이 난 글을 새 문서로 저장하면 새 문서가 생기고 원래 글은 그대로다', async () => {
    const { saver, draft, all, original } = await conflicted();
    const forked = await saver.save(draft('고친 글'), { asNew: true });
    expect(forked).toMatchObject({ ok: true });
    expect(forked.ok && forked.value.id).not.toBe(original.id);
    expect((await all()).sort()).toEqual(['고친 글', '다른 곳의 글'].sort());
  });

  it('새 문서로 저장을 두 번 눌러도 한 개만 생긴다', async () => {
    const { saver, draft, all } = await conflicted();
    expect(await saver.save(draft('고친 글'), { asNew: true })).toMatchObject({ ok: true });
    expect(await saver.save(draft('고친 글'), { asNew: true })).toMatchObject({ ok: true });
    expect((await all()).filter((content) => content === '고친 글')).toHaveLength(1);
  });

  it('새 문서로 저장한 응답을 잃은 뒤 다시 누르면 같은 요청으로 이어서 한 개만 생긴다', async () => {
    const { saver, draft, all, losses } = await conflicted();
    losses.push('after');
    expect(await saver.save(draft('고친 글'), { asNew: true })).toMatchObject({
      error: 'TEMPORARILY_UNAVAILABLE',
    });
    expect(await saver.save(draft('고친 글'), { asNew: true })).toMatchObject({ ok: true });
    expect((await all()).filter((content) => content === '고친 글')).toHaveLength(1);
    expect(await all()).toContain('다른 곳의 글');
  });

  it('원래 글이 처음부터 있던 화면에서 새 문서로 저장해도 원래 글은 바뀌지 않는다', async () => {
    const { saver, draft, all } = await start({ existing: true });
    expect(await saver.save(draft('새 글'), { asNew: true })).toMatchObject({ ok: true });
    expect((await all()).sort()).toEqual(['새 글', '처음 글'].sort());
  });
});
