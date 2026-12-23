import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';

import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import type { DocumentHubErrorCode, Usage } from '@/lib/document-hub/types';

import { errorText, usageText } from './copy';

export function HubLoading({ label }: { label: string }) {
  return (
    <div className="dh-loading" role="status">
      <span className="beta-sr-only">{label}</span>
      {[0, 1, 2].map((row) => (
        <span key={row} className="dh-loading-row" aria-hidden="true" />
      ))}
    </div>
  );
}

const BLOCKED_TITLE: Partial<Record<DocumentHubErrorCode, string>> = {
  UNAUTHENTICATED: '로그인하면 볼 수 있어요',
  DEV_AI_NOT_GRANTED: '아직 쓸 수 없는 계정이에요',
  DOCUMENT_HUB_CLOSED: '문서 허브를 잠시 닫았어요',
  DOCUMENT_NOT_FOUND: '문서를 찾을 수 없어요',
};

// 화면 전체를 대신하는 실패 안내. 원인마다 할 수 있는 행동 하나만 둔다.
export function HubFailure({ code, onRetry }: { code: DocumentHubErrorCode; onRetry: () => void }) {
  return (
    <section className="dh-empty" role="alert">
      <h2 className="beta-h3">{BLOCKED_TITLE[code] ?? '불러오지 못했어요'}</h2>
      <p>
        {code === 'DOCUMENT_NOT_FOUND'
          ? '삭제됐거나 주소가 잘못됐을 수 있어요.'
          : code === 'UNAUTHENTICATED'
            ? '문서는 내 계정에만 보여요.'
            : errorText(code)}
      </p>
      {code === 'UNAUTHENTICATED' ? (
        <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.login}>
          로그인하기
        </Link>
      ) : code === 'DOCUMENT_NOT_FOUND' ? (
        <Link className="beta-btn beta-btn-primary" to={DOCUMENT_HUB_PATHS.home}>
          문서 목록으로
        </Link>
      ) : code === 'DEV_AI_NOT_GRANTED' || code === 'DOCUMENT_HUB_CLOSED' ? (
        <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.landing}>
          처음 화면으로
        </Link>
      ) : (
        <button type="button" className="beta-btn beta-btn-primary" onClick={onRetry}>
          다시 불러오기
        </button>
      )}
    </section>
  );
}

export function UsageMeter({ usage }: { usage: Usage }) {
  const text = usageText(usage);
  return (
    <div className="dh-usage">
      <p>
        <span id="dh-usage-label">저장 공간</span> <strong>{text}</strong>
      </p>
      <div
        className="dh-meter"
        data-state={usage.state}
        role="meter"
        aria-labelledby="dh-usage-label"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={usage.usedPercent}
        aria-valuetext={text}
      >
        <span style={{ width: `${usage.usedPercent}%` }} />
      </div>
    </div>
  );
}

interface HubDialogProps {
  titleId: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

// 브라우저 기본 dialog. 초점 가두기와 Esc 닫기를 브라우저가 맡는다. 닫히면 연 버튼으로 초점이 돌아간다.
export function HubDialog({ titleId, title, onClose, children }: HubDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // 화면에서 빠지기 전에 닫아야 연 버튼으로 초점이 돌아간다.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    // jsdom에는 showModal이 없다.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => dialog.close?.();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dh-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={titleId} className="beta-h3">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
