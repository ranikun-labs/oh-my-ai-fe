import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import {
  BETA_ROUTE_PATHS,
  buildDocumentEditPath,
  buildDocumentPath,
  DOCUMENT_HUB_PATHS,
} from '@/constants/routes';
import { safely } from '@/lib/document-hub/safely';
import { createDocumentSaver } from '@/lib/document-hub/saving';
import type { DocumentHubErrorCode, HubDocument, HubResult } from '@/lib/document-hub/types';

import { DEFAULT_CATEGORY_NAME, errorText } from './copy';
import { useArrivalFocus, useHub } from './hub-context';
import { MarkdownView } from './MarkdownView';
import { HubDialog, HubFailure, HubLoading } from './parts';
import { StorageNoticeDialog } from './StorageNoticeDialog';
import { useLeaveGuard } from './useLeaveGuard';
import { useLoad } from './useLoad';
import { useReturnFocus } from './useReturnFocus';

// 다시 누른다고 될 일이 아니다. 글을 챙겨 나갈 길(내 글 복사하기)을 보인다.
const NO_RETRY: DocumentHubErrorCode[] = [
  'UNAUTHENTICATED',
  'DEV_AI_NOT_GRANTED',
  'DOCUMENT_HUB_CLOSED',
  'DOCUMENT_NOT_FOUND',
  'WRITES_PAUSED',
];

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
  const {
    client,
    categories,
    search,
    refresh,
    endFirst,
    holdFirst,
    denied,
    resume,
    closeKept,
    isNoticeSeen,
    confirmNotice,
    notify,
    hush,
  } = useHub();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const wanted = categories.find((category) => category.id === params.get('category'));
  const [title, setTitle] = useState(current?.document.title ?? '');
  const [content, setContent] = useState(current?.content ?? '');
  // 빈 값은 '고르지 않음'이다. 새 글은 카테고리 항목 없이 저장되고 서버가 '내 문서'에 넣는다.
  // 목록에서 카테고리를 보고 있다가 쓰기 시작했으면 그 카테고리를 고른 상태로 둔다.
  const [picked, setPicked] = useState(current?.document.categoryId ?? wanted?.id ?? '');
  // 다른 계정으로 바뀌어 글만 남은 화면은 이 계정의 카테고리로 다시 고르게 하지 않는다.
  const kept = closeKept !== undefined;
  // 쓰는 동안 옆 칸이나 다른 곳에서 카테고리가 지워질 수 있다. 다른 곳에 몰래 넣지 않고 다시 고르게 한다.
  const gone = picked !== '' && !categories.some((category) => category.id === picked);
  // 직접 고른 카테고리가 지워졌으면 목록이 비어 있어도 다시 고르게 한다. '고르지 않음'을 고르면 저장할 수 있다.
  const mustPick = gone && !kept;
  // 보낼 카테고리. undefined면 항목을 보내지 않는다.
  const chosen = gone || picked === '' ? undefined : picked;
  // 새 글에서 '내 문서'가 이미 목록에 있으면 고르지 않음을 그 항목으로 보여 준다. 같은 항목을 두 번 보이지 않게 한다.
  const defaultBox =
    current === null ? categories.find((c) => c.name === DEFAULT_CATEGORY_NAME) : undefined;
  const shown = mustPick ? '' : picked === '' && defaultBox ? defaultBox.id : picked;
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
  const titleBox = useRef<HTMLTextAreaElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  useArrivalFocus(current ? heading : titleBox, !first);
  const [previewing, setPreviewing] = useState(false);
  // 미리보기를 다녀와도 쓰던 자리로 돌아온다. 글 칸이 스스로 넘기는 브라우저도 있어 두 위치를 모두 기억한다.
  const place = useRef<{ page: number; box: number } | null>(null);
  useLayoutEffect(() => {
    if (previewing || place.current === null) return;
    if (textBox.current) textBox.current.scrollTop = place.current.box;
    document.documentElement.scrollTop = place.current.page;
    place.current = null;
  }, [previewing]);
  function showPreview() {
    if (previewing) return;
    place.current = {
      page: document.documentElement.scrollTop,
      box: textBox.current?.scrollTop ?? 0,
    };
    setPreviewing(true);
  }
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DocumentHubErrorCode | null>(null);
  // 복사 실패만 여기에 남긴다. 복사 성공은 알림(Toast)으로 간다.
  const [copied, setCopied] = useState<'failed' | null>(null);
  // 안내를 확인하면 이어서 할 저장. null이면 묻고 있지 않다.
  const [noticeFor, setNoticeFor] = useState<{ asNew: boolean } | null>(null);
  const [resuming, setResuming] = useState(false);
  const [resumeNote, setResumeNote] = useState<string | null>(null);
  const [saver] = useState(() => createDocumentSaver(client, current));
  // 보낸 글이 저장됐는지 모르는 채 실패했는지.
  const [unsure, setUnsure] = useState(false);
  // 결과를 모르게 된 요청이 보낸 카테고리. undefined면 카테고리 항목 없이 보낸 것이다.
  const [sentTo, setSentTo] = useState<string | undefined>(undefined);
  // 보낸 카테고리가 지워졌으면 결과를 모르는 중에도 풀어 다시 고르게 한다. 저장 전까지 몇 번이든 바꿀 수 있다.
  const sentGone = unsure && sentTo !== undefined && !categories.some((c) => c.id === sentTo);

  const titleMissing = attempted && title.trim() === '';
  const dirty =
    title !== (current?.document.title ?? '') ||
    content !== (current?.content ?? '') ||
    (current !== null && picked !== current.document.categoryId);
  const leaveTo = kept
    ? DOCUMENT_HUB_PATHS.home
    : `${current ? buildDocumentPath(current.document.id) : DOCUMENT_HUB_PATHS.home}${search}`;

  useEffect(() => {
    if (first && dirty) holdFirst();
  }, [first, dirty, holdFirst]);

  const alertBox = useRef<HTMLDivElement>(null);
  // 저장 단추가 사라지므로 안내로 초점을 옮긴다. 다음 순서가 복사 단추다.
  useEffect(() => {
    if (kept) alertBox.current?.focus();
  }, [kept]);
  const saveBox = useRef<HTMLButtonElement>(null);
  useReturnFocus(busy, alertBox);
  useReturnFocus(resuming, saveBox);
  // 첫 글 화면의 안내는 글 아래에 있다. 기다리는 사이 다른 곳을 보고 있어도 보이게 한다.
  useEffect(() => {
    if (first && error !== null) alertBox.current?.scrollIntoView?.({ block: 'center' });
  }, [first, error]);

  const guard = useLeaveGuard(dirty);

  function leave() {
    // 버린 글로 새 쓰기를 시작하지 않는다.
    here.current = false;
    guard.leave();
    // 저장됐을 수도 있는 글이 목록에 보이게 한다.
    if (unsure && !kept) refresh();
    // 첫 글 화면은 목록과 주소가 같아 옮겨 가는 것만으로는 끝나지 않는다.
    if (first) (closeKept ?? endFirst)?.();
  }

  async function save(asNew: boolean, confirmed = isNoticeSeen()) {
    if (busy || kept) return;
    setAttempted(true);
    if (title.trim() === '') {
      document.getElementById('dh-title')?.focus();
      return;
    }
    if (mustPick) {
      document.getElementById('dh-category')?.focus();
      return;
    }
    // 앞선 안내는 글을 따로 저장하지 않는다고 했다. 저장한다는 안내를 확인하기 전에는 아무것도 보내지 않는다.
    if (!confirmed) {
      setNoticeFor({ asNew });
      return;
    }
    setBusy(true);
    setError(null);
    setCopied(null);
    setResumeNote(null);
    const saved = await safely(() =>
      saver.save({ title, categoryId: chosen, content }, { asNew, wanted: () => here.current }),
    );
    setBusy(false);
    if (!saved.ok) {
      // 떠난 뒤라도 앞 요청은 저장됐을 수 있으니 목록을 새로 읽는다.
      if (!here.current) return refresh();
      setError(saved.error);
      // 실패했으면 떠 있는 저장 알림을 바로 내린다. 오류는 아래 안내에 남긴다.
      hush();
      setUnsure(saver.unsure());
      // 다시 고르기를 풀지 정하는 기준은 지금 고른 값이 아니라, 결과를 모르는 요청이 보낸 값이다.
      setSentTo(saver.pendingCategory());
      // 묻는 창이 열린 사이 실패했으면 창을 닫고 까닭을 보인다.
      guard.stay();
      if (saved.error === 'CATEGORY_NOT_FOUND') refresh();
      return;
    }
    refresh();
    if (!here.current) return;
    void navigate(`${buildDocumentPath(saved.value.id)}${search}`, {
      replace: true,
      state: { notice: asNew ? '새 문서로 저장했어요.' : '저장했어요.' },
    });
  }

  // 새 문서가 이미 만들어진 뒤의 충돌이면 그 문서를 열어 최신 글을 읽는다.
  function openLatest() {
    const id = saver.documentId();
    if (id === undefined || id === current?.document.id) onReload();
    else void navigate(`${buildDocumentEditPath(id)}${search}`, { replace: true });
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${content}`);
      setCopied(null);
      notify('글을 복사했어요.');
    } catch {
      hush();
      setCopied('failed');
    }
  }

  const copyButton = (
    <button type="button" className="dh-text-btn" onClick={() => void copyText()}>
      내 글 복사하기
    </button>
  );

  const copyNote = copied ? (
    <p className="beta-note" role="status">
      복사하지 못했어요. 내용을 직접 선택해서 복사해 주세요.
    </p>
  ) : null;

  // 로그인은 탭마다 메모리에만 있다. 새 탭에서 로그인하면 쓰던 화면을 떠나지 않고 이어 갈 수 있다.
  async function continueSignedIn() {
    if (resume === undefined || resuming) return;
    setResuming(true);
    setResumeNote(null);
    const result = await resume();
    if (!here.current) return;
    setResuming(false);
    if (result === 'resumed') {
      setError(null);
      refresh();
      setResumeNote('다시 로그인했어요. 저장하기를 눌러 주세요.');
    } else if (result === 'signed_out') {
      setResumeNote('아직 로그인되지 않았어요. 새 탭에서 로그인한 뒤 다시 눌러 주세요.');
    } else if (result === 'unavailable') {
      setResumeNote(errorText('TEMPORARILY_UNAVAILABLE'));
    }
  }

  const signInAgain =
    resume === undefined ? null : (
      <>
        <p>
          새 탭에서 같은 계정으로 로그인한 뒤 이어서 쓰기를 누르면 저장할 수 있어요. 다른 계정으로
          로그인하면 저장할 수 없어요.
        </p>
        <div className="dh-inline">
          <a className="dh-text-link" href={BETA_ROUTE_PATHS.login} target="_blank" rel="noopener">
            새 탭에서 로그인하기
          </a>
          <button
            type="button"
            className="dh-text-btn"
            disabled={resuming}
            onClick={() => void continueSignedIn()}
          >
            이어서 쓰기
          </button>
        </div>
      </>
    );

  const alerts = kept ? (
    <>
      <div ref={alertBox} tabIndex={-1} className="beta-alert beta-alert-danger" role="alert">
        <strong>다른 계정으로 바뀌어 저장할 수 없어요.</strong>
        <p>
          쓰던 글은 이 화면에만 남아 있어요. 먼저 복사해 주세요. 닫으면 글이 사라지고, 지금 로그인한
          계정의 문서 허브가 열려요.
        </p>
        {copyButton}
      </div>
      {copyNote}
    </>
  ) : (
    <>
      {error ? (
        // 저장에 실패해도 입력칸은 그대로 있다. 쓴 글이 남았다는 것을 먼저 알리고 까닭과 할 일을 잇는다.
        <div
          ref={alertBox}
          tabIndex={-1}
          className={`beta-alert ${error === 'VERSION_CONFLICT' ? 'beta-alert-warn' : 'beta-alert-danger'}`}
          role="alert"
        >
          <strong>
            {unsure ? '저장됐는지 확인하지 못했어요.' : '저장하지 못했어요.'} 쓴 글은 이 화면에
            그대로 있어요.
          </strong>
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
                <button type="button" className="dh-text-btn" disabled={busy} onClick={openLatest}>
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
              <p>
                {unsure && error === 'TEMPORARILY_UNAVAILABLE'
                  ? '잠시 뒤 이 화면에서 다시 저장해 주세요. 이미 저장됐는지는 Dev AI가 먼저 확인해요.'
                  : error === 'CATEGORY_LIMIT_REACHED'
                    ? `${errorText(error)} 다른 카테고리를 골라 저장해 주세요.`
                    : errorText(error)}
              </p>
              {/* 여기서 다시 저장할 수 없는 까닭이면 글을 챙겨 갈 길을 준다. */}
              {error === 'UNAUTHENTICATED' ? signInAgain : null}
              {NO_RETRY.includes(error) || unsure ? copyButton : null}
            </>
          )}
        </div>
      ) : null}
      {resumeNote ? (
        <p className="beta-note" role="status">
          {resumeNote}
        </p>
      ) : null}
      {copyNote}
      {denied !== null && error !== denied ? (
        <div className="beta-alert beta-alert-danger" role="alert">
          <strong>{errorText(denied)}</strong>
          <p>쓴 글은 이 화면에 그대로 있어요. 나가기 전에 복사해 두세요.</p>
          {denied === 'UNAUTHENTICATED' ? signInAgain : null}
          {copyButton}
        </div>
      ) : null}
    </>
  );
  const modes = (
    <div className="dh-modes" role="group" aria-label="쓰기와 미리보기">
      <button type="button" aria-pressed={!previewing} onClick={() => setPreviewing(false)}>
        쓰기
      </button>
      <button type="button" aria-pressed={previewing} onClick={showPreview}>
        미리보기
      </button>
    </div>
  );
  const saveButton = kept ? null : (
    <button ref={saveBox} type="submit" className="beta-btn beta-btn-primary" disabled={busy}>
      {busy ? '저장하고 있어요' : '저장하기'}
    </button>
  );
  // 카테고리가 하나도 없을 때는 고르기 요소가 없으므로 여기서 알린다.
  const willMakeCategory = (
    <p className="dh-note">고르지 않으면 &lsquo;{DEFAULT_CATEGORY_NAME}&rsquo;에 저장돼요.</p>
  );
  const exit = (
    <button
      type="button"
      className="dh-exit"
      onClick={() => {
        if (dirty) guard.ask(leaveTo);
        else if (first) (closeKept ?? endFirst)?.();
        else void navigate(leaveTo);
      }}
    >
      {kept ? '닫기' : first ? '문서 목록' : '취소'}
    </button>
  );

  return (
    <form
      className="dh-editor"
      data-first={first || undefined}
      data-busy={busy || undefined}
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void save(false);
      }}
    >
      {/* 취소와 저장은 글을 넘겨도 늘 위에 있다. 첫 글은 칸 아래에 둔다. */}
      {first ? (
        endFirst || kept ? (
          <div className="dh-bar">{exit}</div>
        ) : null
      ) : (
        <div className="dh-bar">
          {exit}
          {modes}
          {saveButton}
          <div className="dh-bar-alerts">{alerts}</div>
        </div>
      )}
      <h1 ref={heading} tabIndex={-1} className={first ? 'beta-h2' : 'dh-hidden'}>
        {first ? 'AI가 써 준 글, 여기에 모아 두세요' : current ? '문서 수정' : '새 문서'}
      </h1>
      {first ? <p className="dh-sub">붙여 넣고 저장하면 언제든 다시 꺼내 읽을 수 있어요.</p> : null}

      <div className="dh-sheet">
        <textarea
          ref={titleBox}
          id="dh-title"
          className="dh-title-box"
          aria-label="제목"
          placeholder="제목"
          rows={1}
          maxLength={200}
          autoComplete="off"
          value={title}
          // 저장하는 동안 더 쓴 글은 저장되지 않으므로 끝날 때까지 잠근다.
          readOnly={busy || kept}
          aria-invalid={titleMissing || undefined}
          aria-describedby={titleMissing ? 'dh-title-error' : undefined}
          // 긴 제목이 접혀 보이게 여러 줄 칸을 쓰지만, 제목은 한 줄이다.
          onChange={(event) => setTitle(event.target.value.replace(/[\r\n]+/g, ' '))}
          onKeyDown={(event) => {
            // 제목에서 Enter는 글 칸으로 간다. 한글을 조합하는 중의 Enter는 그대로 둔다.
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            textBox.current?.focus();
          }}
        />
        {titleMissing ? (
          <p id="dh-title-error" className="dh-field-error" role="alert">
            제목을 입력해 주세요.
          </p>
        ) : null}

        {categories.length > 0 || mustPick ? (
          <>
            <div className="dh-category">
              <label htmlFor="dh-category">카테고리</label>
              <select
                id="dh-category"
                className="dh-select"
                value={shown}
                // 저장 결과를 모르는 동안에는 바꾸지 않는다. 결과가 정해지면 다시 고를 수 있다.
                // 고른 카테고리가 지워졌으면 풀어 다른 카테고리를 고르게 한다. 이전 요청은 같은 키로 먼저 확인한다.
                disabled={busy || (unsure && !sentGone)}
                aria-invalid={mustPick || undefined}
                aria-describedby={mustPick ? 'dh-category-gone' : undefined}
                onChange={(event) => setPicked(event.target.value)}
              >
                {mustPick ? (
                  <option value="" disabled>
                    카테고리 고르기
                  </option>
                ) : null}
                {current === null && defaultBox === undefined ? (
                  <option value="">고르지 않음 (내 문서에 저장)</option>
                ) : null}
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.id === defaultBox?.id && picked === ''
                      ? ' (고르지 않으면 여기에 저장)'
                      : ''}
                  </option>
                ))}
              </select>
            </div>
            {mustPick ? (
              <p id="dh-category-gone" className="dh-field-error" role="alert">
                고른 카테고리가 삭제됐어요. 다른 카테고리를 골라 주세요.
                {unsure ? ' 저장하면 이전 저장이 됐는지 Dev AI가 먼저 확인해요.' : null}
              </p>
            ) : null}
          </>
        ) : first || kept ? null : (
          willMakeCategory
        )}

        {previewing ? (
          kept ? null : (
            <p className="dh-note">저장하면 이렇게 보여요.</p>
          )
        ) : (
          <div className="dh-help">
            <p id="dh-private-help" className="dh-note">
              비밀번호나 주민등록번호, 건강 정보처럼 민감한 정보와 다른 사람의 정보는 적지 마세요.
            </p>
            {kept ? null : (
              <p id="dh-marks-help" className="dh-note">
                #이나 * 같은 기호가 있어도 그대로 두세요. 저장하면 읽기 좋은 모양으로 보여요.
              </p>
            )}
          </div>
        )}
        <div id="dh-preview" role="region" aria-label="미리보기" hidden={!previewing}>
          {previewing ? <MarkdownView source={content} /> : null}
        </div>
        {/* 미리 보는 동안에도 입력칸을 없애지 않는다. 쓰던 글과 되돌리기 기록이 남는다. */}
        <textarea
          ref={textBox}
          id="dh-content"
          className="dh-content"
          aria-label="내용"
          placeholder="AI가 써 준 답변을 그대로 붙여 넣어도 돼요."
          aria-describedby="dh-private-help dh-marks-help dh-content-help"
          hidden={previewing}
          value={content}
          readOnly={busy || kept}
          onChange={(event) => setContent(event.target.value)}
        />
        <p id="dh-content-help" className="dh-note">
          그림과 파일은 저장되지 않아요.
        </p>
        {first ? (
          <>
            {alerts}
            <div className="dh-sheet-end">
              {modes}
              {saveButton}
            </div>
            {categories.length === 0 && !kept && !mustPick ? willMakeCategory : null}
          </>
        ) : null}
      </div>

      {noticeFor !== null && !kept ? (
        <StorageNoticeDialog
          onClose={() => setNoticeFor(null)}
          onConfirm={() => {
            const { asNew } = noticeFor;
            setNoticeFor(null);
            confirmNotice();
            void save(asNew, true);
          }}
        />
      ) : null}
      {guard.asking ? (
        <HubDialog titleId="dh-leave-title" title="쓰던 글을 버리고 나갈까요?" onClose={guard.stay}>
          <p>
            {unsure && !kept
              ? '이미 저장됐을 수도 있어요. 나간 뒤 목록을 확인해 주세요. 저장되지 않았다면 이 글은 사라져요.'
              : '저장하지 않은 내용은 되돌릴 수 없어요.'}
          </p>
          <div className="dh-actions">
            <button type="button" className="beta-btn beta-btn-second" onClick={leave}>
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
