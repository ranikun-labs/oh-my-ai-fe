import { useCallback, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { buildDocumentPath, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { safely } from '@/lib/document-hub/safely';
import type {
  Category,
  DocumentHubClient,
  DocumentHubErrorCode,
  DocumentSummary,
  HubDocument,
  HubResult,
} from '@/lib/document-hub/types';

import { DEFAULT_CATEGORY_NAME, errorText } from './copy';
import { MarkdownView } from './MarkdownView';
import { HubDialog, HubFailure, HubLoading } from './parts';
import { useIdempotentSend } from './useIdempotentSend';
import { useLeaveGuard } from './useLeaveGuard';
import { useLoad } from './useLoad';

interface DocumentEditPageProps {
  client: DocumentHubClient;
  // 없으면 새 문서다.
  documentId?: string;
}

export function DocumentEditPage({ client, documentId }: DocumentEditPageProps) {
  const load = useCallback(async () => {
    const [categories, found] = await Promise.all([
      client.listCategories(),
      documentId === undefined ? null : client.getDocument(documentId),
    ]);
    if (!categories.ok) return categories;
    if (found !== null && !found.ok) return found;
    return {
      ok: true,
      value: { categories: categories.value.items, current: found?.value ?? null },
    } as const;
  }, [client, documentId]);
  const { result, reload } = useLoad(load);

  if (result === null) return <HubLoading label="불러오고 있어요" />;
  if (!result.ok) return <HubFailure code={result.error} onRetry={reload} />;
  const { categories, current } = result.value;
  // 최신 글을 다시 불러오면 버전이 바뀌므로 입력칸도 새로 시작한다.
  return (
    <Editor
      key={current?.document.version ?? 'new'}
      client={client}
      categories={categories}
      current={current}
      onReload={reload}
    />
  );
}

interface EditorProps {
  client: DocumentHubClient;
  categories: Category[];
  current: HubDocument | null;
  onReload: () => void;
}

function Editor({ client, categories, current, onReload }: EditorProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const wanted = categories.find((category) => category.id === params.get('category'));
  const [title, setTitle] = useState(current?.document.title ?? '');
  const [content, setContent] = useState(current?.content ?? '');
  const [categoryId, setCategoryId] = useState(
    current?.document.categoryId ?? wanted?.id ?? categories[0]?.id ?? '',
  );
  const [previewing, setPreviewing] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DocumentHubErrorCode | null>(null);
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const sendOnce = useIdempotentSend();

  const titleMissing = attempted && title.trim() === '';
  const dirty =
    title !== (current?.document.title ?? '') ||
    content !== (current?.content ?? '') ||
    (current !== null && categoryId !== current.document.categoryId);
  const leaveTo = current ? buildDocumentPath(current.document.id) : DOCUMENT_HUB_PATHS.home;

  const guard = useLeaveGuard(dirty);

  // 카테고리가 하나도 없으면 '내 문서'를 만든다. 그사이 다른 곳에서 만들었으면 그것을 쓴다.
  async function ensureCategory(): Promise<HubResult<string>> {
    if (categoryId) return { ok: true, value: categoryId };
    const made = await sendOnce({ name: DEFAULT_CATEGORY_NAME }, (key) =>
      client.createCategory(DEFAULT_CATEGORY_NAME, key),
    );
    if (made.ok) {
      setCategoryId(made.value.id);
      return { ok: true, value: made.value.id };
    }
    if (made.error !== 'CATEGORY_NAME_CONFLICT') return made;
    const listed = await client.listCategories();
    if (!listed.ok) return listed;
    const same = listed.value.items.find((category) => category.name === DEFAULT_CATEGORY_NAME);
    if (!same) return made;
    setCategoryId(same.id);
    return { ok: true, value: same.id };
  }

  async function send(asNew: boolean): Promise<HubResult<DocumentSummary>> {
    const category = await ensureCategory();
    if (!category.ok) return category;
    const draft = { title: title.trim(), categoryId: category.value, content };
    return current === null || asNew
      ? sendOnce(draft, (key) => client.createDocument(draft, key))
      : client.updateDocument(current.document.id, {
          ...draft,
          expectedVersion: current.document.version,
        });
  }

  async function save(asNew: boolean) {
    if (busy) return;
    setAttempted(true);
    if (title.trim() === '') {
      document.getElementById('dh-title')?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setCopied(null);
    const saved = await safely(() => send(asNew));
    setBusy(false);
    if (!saved.ok) {
      setError(saved.error);
      return;
    }
    void navigate(buildDocumentPath(saved.value.id), {
      replace: true,
      state: { notice: asNew ? '새 문서로 저장했어요.' : '저장했어요.' },
    });
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${content}`);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  }

  const copyButton = (
    <button type="button" className="dh-text-btn" onClick={() => void copyText()}>
      내 글 복사하기
    </button>
  );

  return (
    <form
      className="dh-form dh-editor"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void save(false);
      }}
    >
      <h1 className="beta-h2">{current ? '문서 수정' : '새 문서'}</h1>

      <div className="beta-field">
        <label className="beta-label" htmlFor="dh-title">
          제목
        </label>
        <input
          id="dh-title"
          className="beta-input"
          maxLength={200}
          autoComplete="off"
          value={title}
          // 저장하는 동안 더 쓴 글은 저장되지 않으므로 끝날 때까지 잠근다.
          readOnly={busy}
          aria-invalid={titleMissing || undefined}
          aria-describedby={titleMissing ? 'dh-title-error' : undefined}
          onChange={(event) => setTitle(event.target.value)}
        />
        {titleMissing ? (
          <p id="dh-title-error" className="beta-note" role="alert">
            제목을 입력해 주세요.
          </p>
        ) : null}
      </div>

      {categories.length > 0 ? (
        <div className="beta-field">
          <label className="beta-label" htmlFor="dh-category">
            카테고리
          </label>
          <select
            id="dh-category"
            className="beta-input"
            value={categoryId}
            disabled={busy}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p className="beta-alert">
          아직 카테고리가 없어요. 저장하면 &lsquo;{DEFAULT_CATEGORY_NAME}&rsquo; 카테고리를 만들어
          넣어 둘게요.
        </p>
      )}

      <div className="beta-field">
        <div className="dh-content-head">
          <label className="beta-label" htmlFor="dh-content">
            내용
          </label>
          <button
            type="button"
            className="dh-text-btn"
            aria-expanded={previewing}
            aria-controls="dh-preview"
            onClick={() => setPreviewing((value) => !value)}
          >
            {previewing ? '이어서 쓰기' : '미리보기'}
          </button>
        </div>
        <div id="dh-preview" role="region" aria-label="미리보기" hidden={!previewing}>
          {previewing ? <MarkdownView source={content} /> : null}
        </div>
        {/* 미리 보는 동안에도 입력칸을 없애지 않는다. 쓰던 글과 되돌리기 기록이 남는다. */}
        <textarea
          id="dh-content"
          className="beta-input dh-content"
          aria-describedby="dh-content-help"
          hidden={previewing}
          value={content}
          readOnly={busy}
          onChange={(event) => setContent(event.target.value)}
        />
        <p id="dh-content-help" className="beta-note" hidden={previewing}>
          AI가 써 준 답변을 그대로 붙여 넣어도 돼요. 그림과 파일은 저장되지 않아요.
        </p>
      </div>

      {error === 'STORAGE_QUOTA_EXCEEDED' ? (
        <div className="beta-alert beta-alert-danger" role="alert">
          <strong>저장 공간이 부족해서 저장하지 못했어요.</strong>
          <p>
            쓴 글은 아직 이 화면에만 있어요. 글을 복사해 두고, 안 쓰는 문서를 삭제한 뒤 다시 저장해
            주세요.
          </p>
          {copyButton}
        </div>
      ) : error === 'VERSION_CONFLICT' ? (
        <div className="beta-alert beta-alert-warn" role="alert">
          <strong>다른 곳에서 먼저 수정됐어요.</strong>
          <p>
            그 내용을 덮어쓰지 않으려고 저장을 멈췄어요. 내 글을 새 문서로 저장하거나, 최신 글을
            불러와 다시 고쳐 주세요. 최신 글을 불러오면 지금 쓴 글은 사라져요.
          </p>
          <div className="dh-inline">
            <button
              type="button"
              className="dh-text-btn"
              disabled={busy}
              onClick={() => void save(true)}
            >
              새 문서로 저장하기
            </button>
            {copyButton}
            <button type="button" className="dh-text-btn" disabled={busy} onClick={onReload}>
              최신 글 불러오기
            </button>
          </div>
        </div>
      ) : error ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {errorText(error)}
          {error === 'UNAUTHENTICATED' || error === 'DOCUMENT_NOT_FOUND' ? copyButton : null}
        </p>
      ) : null}
      {copied ? (
        <p className="beta-note" role="status">
          {copied === 'done'
            ? '글을 복사했어요.'
            : '복사하지 못했어요. 내용을 직접 선택해서 복사해 주세요.'}
        </p>
      ) : null}

      <div className="dh-actions">
        <button
          type="button"
          className="beta-btn beta-btn-second"
          onClick={() => (dirty ? guard.ask(leaveTo) : void navigate(leaveTo))}
        >
          취소
        </button>
        <button type="submit" className="beta-btn beta-btn-primary" disabled={busy}>
          {busy ? '저장하고 있어요' : '저장하기'}
        </button>
      </div>

      {guard.asking ? (
        <HubDialog titleId="dh-leave-title" title="쓰던 글을 버리고 나갈까요?" onClose={guard.stay}>
          <p>저장하지 않은 내용은 되돌릴 수 없어요.</p>
          <div className="dh-actions">
            <button type="button" className="beta-btn beta-btn-second" onClick={guard.leave}>
              버리고 나가기
            </button>
            <button type="button" className="beta-btn beta-btn-primary" onClick={guard.stay}>
              계속 쓰기
            </button>
          </div>
        </HubDialog>
      ) : null}
    </form>
  );
}
