import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';

import { safely } from '@/lib/document-hub/safely';
import type {
  Category,
  DocumentHubClient,
  DocumentHubErrorCode,
  HubResult,
} from '@/lib/document-hub/types';

import { errorText } from './copy';
import { HubDialog } from './parts';
import { StorageNoticeDialog } from './StorageNoticeDialog';
import { useIdempotentSend } from './useIdempotentSend';
import { useReturnFocus } from './useReturnFocus';

interface CategoryDialogProps {
  client: DocumentHubClient;
  categories: Category[];
  // 목록을 새로 읽는 중이면 버전이 낡았을 수 있어 확정 버튼을 막는다.
  refreshing: boolean;
  // 저장 안내를 확인했는지. 카테고리 이름도 서버에 저장되므로 확인하기 전에는 보내지 않는다(RPL-633).
  isNoticeSeen: () => boolean;
  confirmNotice: () => void;
  onChanged: () => void;
  onShowDocuments: (id: string) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}

type Step = { kind: 'list' } | { kind: 'rename' | 'delete'; id: string };

export function CategoryDialog(props: CategoryDialogProps) {
  const { client, categories, refreshing, onChanged, onShowDocuments, onDeleted, onClose } = props;
  const { isNoticeSeen, confirmNotice } = props;
  const [askingNotice, setAskingNotice] = useState(false);
  const [step, setStep] = useState<Step>({ kind: 'list' });
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DocumentHubErrorCode | null>(null);
  const sendOnce = useIdempotentSend();

  const waiting = busy || refreshing;
  useReturnFocus(waiting);
  // 다른 곳에서 먼저 바뀌어 충돌하면 초점을 안내 문장으로 옮겨, 다시 읽어야 한다는 것을 바로 알린다.
  // 목록을 다시 읽을 때까지 기다리지 않는다. 기다렸다 옮기면 그사이 사람이 옮긴 초점을 빼앗는다.
  const alertRef = useRef<HTMLParagraphElement>(null);
  const conflicted = useRef(false);
  useLayoutEffect(() => {
    if (!conflicted.current || !alertRef.current) return;
    conflicted.current = false;
    alertRef.current.focus();
  });
  // 항상 최신 목록에서 찾는다. 그사이 사라졌으면 목록 단계로 보인다.
  const target =
    step.kind === 'list' ? undefined : categories.find((category) => category.id === step.id);

  function go(next: Step, startName = '') {
    setStep(next);
    setName(startName);
    setError(null);
  }

  async function run<T>(work: () => Promise<HubResult<T>>) {
    if (busy) return false;
    setBusy(true);
    setError(null);
    const result = await safely(work);
    setBusy(false);
    if (result.ok) {
      onChanged();
      go({ kind: 'list' });
      return true;
    }
    setError(result.error);
    // 다른 곳에서 바뀐 경우 목록을 새로 읽고 처음 단계로 돌아간다. 낡은 버전으로 다시 보내지 않는다.
    if (result.error === 'VERSION_CONFLICT' || result.error === 'CATEGORY_NOT_FOUND') {
      conflicted.current = true;
      onChanged();
      setStep({ kind: 'list' });
      setName('');
    }
    return false;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || waiting) return;
    if (isNoticeSeen()) send();
    else setAskingNotice(true);
  }

  function send() {
    const value = name.trim();
    void run<Category>(() =>
      target
        ? client.renameCategory(target.id, value, target.version)
        : sendOnce({ name: value }, (key) => client.createCategory(value, key)),
    );
  }

  const alert = error ? (
    <p ref={alertRef} tabIndex={-1} className="beta-alert beta-alert-danger" role="alert">
      {errorText(error)}
    </p>
  ) : null;

  if (askingNotice) {
    return (
      <StorageNoticeDialog
        key="notice"
        onClose={() => setAskingNotice(false)}
        onConfirm={() => {
          setAskingNotice(false);
          confirmNotice();
          send();
        }}
      />
    );
  }

  if (step.kind === 'delete' && target) {
    const blocked = target.documentCount > 0 || error === 'CATEGORY_NOT_EMPTY';
    return (
      <HubDialog
        key="delete"
        titleId="dh-category-title"
        title={blocked ? '문서를 먼저 옮겨 주세요' : `'${target.name}' 카테고리를 삭제할까요?`}
        onClose={() => go({ kind: 'list' })}
      >
        <p>
          {blocked
            ? `'${target.name}'에 문서가 남아 있어서 삭제할 수 없어요. 문서를 다른 카테고리로 옮기거나 삭제한 뒤 다시 해 주세요.`
            : '삭제하면 되돌릴 수 없어요. 문서는 하나도 지워지지 않아요.'}
        </p>
        {blocked ? null : alert}
        <div className="dh-actions">
          <button
            type="button"
            className="beta-btn beta-btn-second"
            onClick={() => go({ kind: 'list' })}
          >
            {blocked ? '닫기' : '취소'}
          </button>
          {blocked ? (
            <button
              type="button"
              className="beta-btn beta-btn-primary"
              onClick={() => onShowDocuments(target.id)}
            >
              문서 보기
            </button>
          ) : (
            <button
              type="button"
              className="beta-btn dh-btn-danger"
              disabled={waiting}
              onClick={() =>
                void run(() => client.deleteCategory(target.id, target.version)).then((done) => {
                  if (done) onDeleted(target.id);
                })
              }
            >
              삭제하기
            </button>
          )}
        </div>
      </HubDialog>
    );
  }

  const renaming = step.kind === 'rename' && target !== undefined;
  return (
    <HubDialog
      key={renaming ? 'rename' : 'list'}
      titleId="dh-category-title"
      title={renaming ? '카테고리 이름 바꾸기' : '카테고리 관리'}
      onClose={renaming ? () => go({ kind: 'list' }) : onClose}
    >
      {!renaming && categories.length > 0 ? (
        <ul className="dh-manage">
          {categories.map((category) => (
            <li key={category.id}>
              <span className="dh-manage-name">
                {category.name} <span>{category.documentCount}</span>
              </span>
              <button
                type="button"
                className="dh-text-btn"
                aria-label={`${category.name} 이름 바꾸기`}
                onClick={() => go({ kind: 'rename', id: category.id }, category.name)}
              >
                이름 바꾸기
              </button>
              <button
                type="button"
                className="dh-text-btn dh-text-danger"
                aria-label={`${category.name} 삭제`}
                onClick={() => go({ kind: 'delete', id: category.id })}
              >
                삭제
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form className="dh-form" onSubmit={submit}>
        <label className="beta-label" htmlFor="dh-category-name">
          {renaming ? '새 이름' : '새 카테고리'}
        </label>
        <input
          id="dh-category-name"
          className="beta-input"
          maxLength={50}
          autoComplete="off"
          placeholder="예: 회의, 레시피"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {alert}
        <div className="dh-actions">
          <button
            type="button"
            className="beta-btn beta-btn-second"
            onClick={renaming ? () => go({ kind: 'list' }) : onClose}
          >
            {renaming ? '취소' : '닫기'}
          </button>
          <button
            type="submit"
            className="beta-btn beta-btn-primary"
            disabled={waiting || name.trim() === ''}
          >
            {renaming ? '바꾸기' : '만들기'}
          </button>
        </div>
      </form>
    </HubDialog>
  );
}
