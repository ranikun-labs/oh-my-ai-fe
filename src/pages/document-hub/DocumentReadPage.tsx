import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { buildDocumentEditPath, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import type { DocumentHubClient, DocumentHubErrorCode, HubResult } from '@/lib/document-hub/types';

import { errorText, formatDay } from './copy';
import { downloadMarkdown } from './download';
import { MarkdownText } from './MarkdownText';
import { HubDialog, HubFailure, HubLoading } from './parts';
import { useLoad } from './useLoad';

export function DocumentReadPage({
  client,
  documentId,
}: {
  client: DocumentHubClient;
  documentId: string;
}) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [dialog, setDialog] = useState<'move' | 'delete' | null>(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DocumentHubErrorCode | null>(null);
  const [notice, setNotice] = useState<string | null>(
    (state as { notice?: string } | null)?.notice ?? null,
  );

  const load = useCallback(async () => {
    const [found, categories] = await Promise.all([
      client.getDocument(documentId),
      client.listCategories(),
    ]);
    if (!found.ok) return found;
    if (!categories.ok) return categories;
    return { ok: true, value: { ...found.value, categories: categories.value.items } } as const;
  }, [client, documentId]);
  const { result, last, reload } = useLoad(load);

  const shown = result ?? (last?.ok ? last : null);
  if (shown === null) return <HubLoading label="문서를 불러오고 있어요" />;
  if (!shown.ok) return <HubFailure code={shown.error} onRetry={reload} />;

  const { document: info, content, categories } = shown.value;
  // 옮긴 직후처럼 새로 읽는 중이면 화면의 버전이 낡았다. 다 읽을 때까지 확정 버튼을 막는다.
  const waiting = busy || result === null;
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
    const outcome = await work();
    setBusy(false);
    if (outcome.ok) return done();
    setError(outcome.error);
    // 다른 곳에서 바뀐 문서는 새로 읽어 보여 준 뒤에만 다시 하게 한다.
    if (outcome.error === 'VERSION_CONFLICT' || outcome.error === 'DOCUMENT_NOT_FOUND') {
      setDialog(null);
      reload();
    }
  }

  const alert = error ? (
    <p className="beta-alert beta-alert-danger" role="alert">
      {errorText(error)}
    </p>
  ) : null;

  return (
    <article className="dh-doc">
      <Link className="dh-back" to={DOCUMENT_HUB_PATHS.home}>
        ← 문서 목록
      </Link>
      <h1 className="beta-h2">{info.title}</h1>
      <p className="dh-sub">
        {[
          categories.find((category) => category.id === info.categoryId)?.name,
          `${formatDay(info.updatedAt)} 수정`,
          info.source === 'mcp' ? 'AI가 저장' : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="dh-tools">
        <Link className="beta-btn beta-btn-second" to={buildDocumentEditPath(info.id)}>
          수정
        </Link>
        <button type="button" className="beta-btn beta-btn-second" onClick={() => open('move')}>
          이동
        </button>
        <button
          type="button"
          className="beta-btn beta-btn-second dh-text-danger"
          onClick={() => open('delete')}
        >
          삭제
        </button>
        <button
          type="button"
          className="dh-text-btn"
          onClick={() => downloadMarkdown(info.title, content)}
        >
          파일로 내려받기
        </button>
      </div>
      {notice ? (
        <p className="beta-alert" role="status">
          {notice}
        </p>
      ) : null}
      {dialog === null ? alert : null}
      {content.trim() === '' ? (
        <p className="dh-sub">아직 내용이 없어요.</p>
      ) : (
        <MarkdownText source={content} />
      )}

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
                  () =>
                    void navigate(DOCUMENT_HUB_PATHS.home, {
                      replace: true,
                      state: { notice: '문서를 삭제했어요.' },
                    }),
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
