import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { buildDocumentPath, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { safely } from '@/lib/document-hub/safely';
import type {
  DocumentHubErrorCode,
  DocumentSummary,
  HubDocument,
  HubResult,
} from '@/lib/document-hub/types';

import { DEFAULT_CATEGORY_NAME, errorText } from './copy';
import { useArrivalFocus, useHub } from './hub-context';
import { MarkdownView } from './MarkdownView';
import { HubDialog, HubFailure, HubLoading } from './parts';
import { useIdempotentSend } from './useIdempotentSend';
import { useLeaveGuard } from './useLeaveGuard';
import { useLoad } from './useLoad';

interface DocumentEditPageProps {
  // 없으면 새 문서다.
  documentId?: string;
  // 문서가 하나도 없을 때 목록 대신 보이는 첫 글.
  first?: boolean;
}

export function DocumentEditPage({ documentId, first = false }: DocumentEditPageProps) {
  const { client } = useHub();
  const load = useCallback(
    async (): Promise<HubResult<HubDocument | null>> =>
      documentId === undefined ? { ok: true, value: null } : client.getDocument(documentId),
    [client, documentId],
  );
  const { result, reload } = useLoad(load);

  if (result === null) return <HubLoading label="불러오고 있어요" />;
  if (!result.ok) return <HubFailure code={result.error} onRetry={reload} />;
  // 최신 글을 다시 불러오면 버전이 바뀌므로 입력칸도 새로 시작한다.
  return (
    <Editor
      key={result.value?.document.version ?? 'new'}
      current={result.value}
      first={first}
      onReload={reload}
    />
  );
}

interface EditorProps {
  current: HubDocument | null;
  first: boolean;
  onReload: () => void;
}

function Editor({ current, first, onReload }: EditorProps) {
  const { client, categories, search, refresh } = useHub();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const wanted = categories.find((category) => category.id === params.get('category'));
  const [title, setTitle] = useState(current?.document.title ?? '');
  const [content, setContent] = useState(current?.content ?? '');
  const [picked, setPicked] = useState(
    current?.document.categoryId ?? wanted?.id ?? categories[0]?.id ?? '',
  );
  const [madeId, setMadeId] = useState<string>();
  // 쓰는 동안 옆 칸이나 다른 곳에서 카테고리가 지워질 수 있다. 다른 곳에 몰래 넣지 않고 다시 고르게 한다.
  // 방금 만든 '내 문서'는 목록에 아직 없을 수 있어 뺀다.
  const gone = picked !== madeId && !categories.some((category) => category.id === picked);
  const mustPick = gone && categories.length > 0;
  const categoryId = gone ? '' : picked;
  // 다른 곳에서 새로 만든 카테고리일 수도 있으니 한 번 새로 읽어 확인한다.
  useEffect(() => {
    if (mustPick) refresh();
  }, [mustPick, refresh]);
  // 저장하는 동안 버리고 나갔으면, 저장이 끝나도 떠난 사람을 도로 데려오지 않는다.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  useArrivalFocus(current ? heading : titleBox, !first);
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
    (current !== null && picked !== current.document.categoryId);
  const leaveTo = `${current ? buildDocumentPath(current.document.id) : DOCUMENT_HUB_PATHS.home}${search}`;

  const guard = useLeaveGuard(dirty);

  // 카테고리가 하나도 없으면 '내 문서'를 만든다. 그사이 다른 곳에서 만들었으면 그것을 쓴다.
  async function ensureCategory(): Promise<HubResult<string>> {
    if (categoryId) return { ok: true, value: categoryId };
    const made = await sendOnce({ name: DEFAULT_CATEGORY_NAME }, (key) =>
      client.createCategory(DEFAULT_CATEGORY_NAME, key),
    );
    if (made.ok) {
      setMadeId(made.value.id);
      setPicked(made.value.id);
      return { ok: true, value: made.value.id };
    }
    if (made.error !== 'CATEGORY_NAME_CONFLICT') return made;
    const listed = await client.listCategories();
    if (!listed.ok) return listed;
    const same = listed.value.items.find((category) => category.name === DEFAULT_CATEGORY_NAME);
    if (!same) return made;
    setMadeId(same.id);
    setPicked(same.id);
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
    if (mustPick) {
      document.getElementById('dh-category')?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setCopied(null);
    const saved = await safely(() => send(asNew));
    setBusy(false);
    if (!saved.ok) {
      setError(saved.error);
      // 묻는 창이 열린 사이 실패했으면 창을 닫고 까닭을 보인다.
      guard.stay();
      if (saved.error === 'CATEGORY_NOT_FOUND') {
        setMadeId(undefined);
        refresh();
      }
      return;
    }
    refresh();
    if (!here.current) return;
    void navigate(`${buildDocumentPath(saved.value.id)}${search}`, {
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
      <h1 ref={heading} tabIndex={-1} className="beta-h2">
        {first ? 'AI가 써 준 글, 여기에 모아 두세요' : current ? '문서 수정' : '새 문서'}
      </h1>
      {first ? <p className="dh-sub">붙여 넣고 저장하면 언제든 다시 꺼내 읽을 수 있어요.</p> : null}

      <div className="beta-field">
        <label className="beta-label" htmlFor="dh-title">
          제목
        </label>
        <input
          ref={titleBox}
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
          onKeyDown={(event) => {
            // 제목에서 Enter는 저장이 아니라 글 칸으로 간다. 한글을 조합하는 중의 Enter는 그대로 둔다.
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            textBox.current?.focus();
          }}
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
            aria-invalid={(attempted && mustPick) || undefined}
            aria-describedby={mustPick ? 'dh-category-gone' : undefined}
            onChange={(event) => setPicked(event.target.value)}
          >
            {mustPick ? (
              <option value="" disabled>
                다시 골라 주세요
              </option>
            ) : null}
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          {mustPick ? (
            <p id="dh-category-gone" className="beta-note" role="alert">
              고른 카테고리가 삭제됐어요. 다른 카테고리를 골라 주세요.
            </p>
          ) : null}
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
          ref={textBox}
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

      {error ? (
        // 저장에 실패해도 입력칸은 그대로 있다. 쓴 글이 남았다는 것을 먼저 알리고 까닭과 할 일을 잇는다.
        <div
          className={`beta-alert ${error === 'VERSION_CONFLICT' ? 'beta-alert-warn' : 'beta-alert-danger'}`}
          role="alert"
        >
          <strong>저장하지 못했어요. 쓴 글은 이 화면에 그대로 있어요.</strong>
          {error === 'VERSION_CONFLICT' ? (
            <>
              <p>
                다른 곳에서 먼저 수정됐어요. 그 내용을 덮어쓰지 않으려고 저장을 멈췄어요. 내 글을 새
                문서로 저장하거나, 최신 글을 불러와 다시 고쳐 주세요. 최신 글을 불러오면 지금 쓴
                글은 사라져요.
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
            </>
          ) : error === 'STORAGE_QUOTA_EXCEEDED' ? (
            <>
              <p>
                저장 공간이 부족해요. 글을 복사해 두고, 안 쓰는 문서를 삭제한 뒤 다시 저장해 주세요.
              </p>
              {copyButton}
            </>
          ) : (
            <>
              <p>{errorText(error)}</p>
              {error === 'UNAUTHENTICATED' || error === 'DOCUMENT_NOT_FOUND' ? copyButton : null}
            </>
          )}
        </div>
      ) : null}
      {copied ? (
        <p className="beta-note" role="status">
          {copied === 'done'
            ? '글을 복사했어요.'
            : '복사하지 못했어요. 내용을 직접 선택해서 복사해 주세요.'}
        </p>
      ) : null}

      <div className="dh-actions">
        {first ? null : (
          <button
            type="button"
            className="beta-btn beta-btn-second"
            onClick={() => (dirty ? guard.ask(leaveTo) : void navigate(leaveTo))}
          >
            취소
          </button>
        )}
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
            <button
              type="button"
              className="beta-btn beta-btn-primary"
              data-first-focus
              onClick={guard.stay}
            >
              계속 쓰기
            </button>
          </div>
        </HubDialog>
      ) : null}
    </form>
  );
}
