import { describe, expect, it } from 'vitest';

import { createMockDocumentHub } from './mock';
import type { HubResult } from './types';

function value<T>(result: HubResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe('document hub mock contract', () => {
  it('finds titles regardless of case and Hangul composition, newest first', async () => {
    const hub = createMockDocumentHub('empty');
    const { id } = value(await hub.createCategory('일', 'c1'));
    for (const title of ['Report 하나', 'report 둘', '메모'])
      value(await hub.createDocument({ title, categoryId: id, content: '' }, title));
    const found = value(await hub.listDocuments({ q: 'REPORT' }));
    expect(found.items.map((item) => item.title)).toEqual(['report 둘', 'Report 하나']);
    expect(value(await hub.listDocuments({ q: '메모'.normalize('NFD') })).items).toHaveLength(1);
  });

  it('pages with a cursor and rejects a cursor from another search', async () => {
    const hub = createMockDocumentHub();
    const first = value(await hub.listDocuments({ limit: 4 }));
    expect(first.items).toHaveLength(4);
    const next = value(await hub.listDocuments({ limit: 4, cursor: first.nextCursor! }));
    expect(next.items).toHaveLength(2);
    expect(next.nextCursor).toBeNull();
    expect(await hub.listDocuments({ q: '회의', cursor: first.nextCursor! })).toEqual({
      ok: false,
      error: 'INVALID_CURSOR',
    });
  });

  it('does not create twice for the same key and rejects a reused key', async () => {
    const hub = createMockDocumentHub('empty');
    const { id } = value(await hub.createCategory('일', 'c1'));
    const draft = { title: '한 번', categoryId: id, content: '' };
    const made = value(await hub.createDocument(draft, 'k'));
    expect(value(await hub.createDocument(draft, 'k')).id).toBe(made.id);
    expect(value(await hub.getUsage()).documentCount).toBe(1);
    expect(await hub.createDocument({ ...draft, title: '다름' }, 'k')).toEqual({
      ok: false,
      error: 'IDEMPOTENCY_KEY_REUSED',
    });
  });

  it('blocks only growth when storage is full', async () => {
    const hub = createMockDocumentHub('full');
    const [item] = value(await hub.listDocuments({})).items;
    const grown = { expectedVersion: 1, content: '가'.repeat(5000) };
    expect(await hub.updateDocument(item.id, grown)).toMatchObject({
      error: 'STORAGE_QUOTA_EXCEEDED',
    });
    expect(await hub.getDocument(item.id)).toMatchObject({ ok: true });
    expect(await hub.deleteDocument(item.id, 1)).toMatchObject({ ok: true });
    expect(value(await hub.getUsage())).toMatchObject({ usedPercent: 99, state: 'near_limit' });
  });

  it('rejects an old version and a category that still has documents', async () => {
    const hub = createMockDocumentHub();
    const [item] = value(await hub.listDocuments({})).items;
    expect(await hub.deleteDocument(item.id, 9)).toMatchObject({ error: 'VERSION_CONFLICT' });
    expect(await hub.deleteCategory(item.categoryId, 1)).toMatchObject({
      error: 'CATEGORY_NOT_EMPTY',
    });
  });
});

describe('document hub mock: 기본 문서함과 쓰기 중단', () => {
  it('카테고리 없이 만들면 내 문서를 찾거나 만들어 넣고 그 번호를 돌려준다', async () => {
    const hub = createMockDocumentHub('empty');
    const first = value(await hub.createDocument({ title: '하나', content: '' }, 'k1'));
    const second = value(await hub.createDocument({ title: '둘', content: '' }, 'k2'));
    expect(second.categoryId).toBe(first.categoryId);
    const listed = value(await hub.listCategories());
    expect(listed.items).toMatchObject([{ name: '내 문서', documentCount: 2 }]);
  });

  it('쓰기 중단이면 쓰기를 모두 거부하고 읽기는 그대로 된다', async () => {
    const hub = createMockDocumentHub('writes-paused');
    expect(await hub.createCategory('일', 'c')).toEqual({ ok: false, error: 'WRITES_PAUSED' });
    expect(await hub.createDocument({ title: '글', content: '' }, 'd')).toEqual({
      ok: false,
      error: 'WRITES_PAUSED',
    });
    expect(await hub.deleteDocument('0', 1)).toEqual({ ok: false, error: 'WRITES_PAUSED' });
    expect(value(await hub.listDocuments({})).items.length).toBeGreaterThan(0);
    expect(value(await hub.getUsage()).documentCount).toBeGreaterThan(0);
  });
});
