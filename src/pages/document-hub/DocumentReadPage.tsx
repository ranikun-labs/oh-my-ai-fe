import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { buildDocumentEditPath, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { safely } from '@/lib/document-hub/safely';
import type { DocumentHubErrorCode, HubResult } from '@/lib/document-hub/types';

import { errorText, formatDay } from './copy';
import { downloadMarkdown } from './download';
import { MarkdownView } from './MarkdownView';
import { HubDialog, HubFailure, HubLoading } from './parts';
import { DocumentMenu } from './DocumentMenu';
import { useArrivalFocus, useHub } from './hub-context';
import { useLoad } from './useLoad';
import { useReturnFocus } from './useReturnFocus';

interface DocumentReadPageProps {
  documentId: string;
  // 사람이 고르지 않고 PC 첫 화면에 보이는 글. 초점을 옮기지 않는다.
  preview?: boolean;
}

export function DocumentReadPage({ documentId, preview = false }: DocumentReadPageProps) {
  const { client, categories, search, refresh } = useHub();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [dialog, setDialog] = useState<'move' | 'delete' | null>(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DocumentHubErrorCode | null>(null);
  const [notice, setNotice] = useState<string | null>(
    (state as { notice?: string } | null)?.notice ?? null,
  );

  // 응답이 늦는 사이 이 글을 떠났는지.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const alertBox = useRef<HTMLParagraphElement>(null);
  useReturnFocus(busy, alertBox);

  const load = useCallback(() => client.getDocument(documentId), [client, documentId]);
  const { result, last, reload } = useLoad(load);

  const shown = result ?? (last?.ok ? last : null);
  const heading = useRef<HTMLHeadingElement>(null);
  useArrivalFocus(heading, shown?.ok === true && !preview);
  if (shown === null) return <HubLoading label="문서를 불러오고 있어요" />;
  if (!shown.ok) return <HubFailure code={shown.error} onRetry={reload} />;

  const { document: info, content } = shown.value;
  // 옮긴 직후처럼 새로 읽는 중이면 화면의 버전이 낡았다. 다 읽을 때까지 확정 버튼을 막는다.
  const waiting = busy || result === null;
  // 목록만 연 화면의 h1은 '문서 허브'다.
  const Title = preview ? 'h2' : 'h1';
  const others = categories.filter((category) => category.id !== info.categoryId);

  function open(next: 'move' | 'delete') {
    setTarget('');
    setError(null);
    setNotice(null);
    setDialog(next);
  }

  async function run<T>(work: () => Promise<HubResult<T>>, done: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const outcome = await safely(work);
    // 이미 다른 화면에 있으면 데려오지 않고 목록만 새로 읽는다.
    if (!here.current) return refresh();
    setBusy(false);
    if (outcome.ok) return done();
    setError(outcome.error);
    // 다른 곳에서 바뀐 문서는 새로 읽어 보여 준 뒤에만 다시 하게 한다.
    if (outcome.error === 'VERSION_CONFLICT' || outcome.error === 'DOCUMENT_NOT_FOUND') {
      setDialog(null);
      reload();
      refresh();
    }
  }

  const alert = error ? (
    <p ref={alertBox} tabIndex={-1} className="beta-alert beta-alert-danger" role="alert">
      {errorText(error)}
    </p>
  ) : null;

  return (
    <article className="dh-doc">
      <div className="dh-bar">
        <Link className="dh-back" to={`${DOCUMENT_HUB_PATHS.home}${search}`}>
          ← 문서 목록
        </Link>
        <DocumentMenu
          onMove={() => open('move')}
          onDownload={() => downloadMarkdown(info.title, content)}
          onDelete={() => open('delete')}
        />
        <Link
          className="beta-btn beta-btn-second"
          to={`${buildDocumentEditPath(info.id)}${search}`}
        >
          수정
        </Link>
      </div>
      <Title id="dh-doc-title" ref={heading} tabIndex={-1} className="beta-h2">
        {info.title}
      </Title>
      <p className="dh-sub">
        {[
          categories.find((category) => category.id === info.categoryId)?.name,
          `${formatDay(info.updatedAt)} 수정`,
          info.source === 'mcp' ? 'AI가 저장' : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {notice ? (
        <p className="beta-alert" role="status">
          {notice}
        </p>
      ) : null}
      {dialog === null ? alert : null}
      <MarkdownView source={content} />

      {dialog === 'move' ? (
        <HubDialog
          key="move"
          titleId="dh-move-title"
          title="어디로 옮길까요?"
          onClose={() => setDialog(null)}
        >
          {others.length === 0 ? (
            <p>옮길 다른 카테고리가 없어요. 문서 목록에서 카테고리를 먼저 만들어 주세요.</p>
          ) : (
            <fieldset className="dh-choices">
              <legend className="beta-sr-only">옮길 카테고리</legend>
              {others.map((category) => (
                <label key={category.id}>
                  <input
                    type="radio"
                    name="dh-move"
                    checked={target === category.id}
                    onChange={() => setTarget(category.id)}
                  />
                  {category.name}
                </label>
              ))}
            </fieldset>
          )}
          {alert}
          <div className="dh-actions">
            <button
              type="button"
              className="beta-btn beta-btn-second"
              onClick={() => setDialog(null)}
            >
              취소
            </button>
            {others.length > 0 ? (
              <button
                type="button"
                className="beta-btn beta-btn-primary"
                disabled={waiting || target === ''}
                onClick={() =>
                  void run(
                    () =>
                      client.updateDocument(info.id, {
                        expectedVersion: info.version,
                        categoryId: target,
                      }),
                    () => {
                      setDialog(null);
                      setNotice('문서를 옮겼어요.');
                      reload();
                      refresh();
                    },
                  )
                }
              >
                옮기기
              </button>
            ) : null}
          </div>
        </HubDialog>
      ) : null}

      {dialog === 'delete' ? (
        <HubDialog
          key="delete"
          titleId="dh-delete-title"
          title="이 문서를 삭제할까요?"
          onClose={() => setDialog(null)}
        >
          <p>
            <strong>{info.title}</strong>
          </p>
          <p>삭제하면 되돌릴 수 없어요.</p>
          {alert}
          <div className="dh-actions">
            <button
              type="button"
              className="beta-btn beta-btn-second"
              onClick={() => setDialog(null)}
            >
              취소
            </button>
            <button
              type="button"
              className="beta-btn dh-btn-danger"
              disabled={waiting}
              onClick={() =>
                void run(
                  () => client.deleteDocument(info.id, info.version),
                  () => {
                    // 주소가 바뀌는 경우(문서 주소에서 목록으로)에는 HubLayout이 한 번 새로 읽는다.
                    // 넓은 화면의 미리 보기는 주소가 그대로라 여기서 한 번 읽는다(RPL-633). 두 경로 모두 1회다.
                    if (preview) refresh();
                    void navigate(`${DOCUMENT_HUB_PATHS.home}${search}`, {
                      replace: true,
                      state: { notice: '문서를 삭제했어요.' },
                    });
                  },
                )
              }
            >
              삭제하기
            </button>
          </div>
        </HubDialog>
      ) : null}
    </article>
  );
}
