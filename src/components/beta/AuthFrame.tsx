import type { ReactNode } from 'react';

import '@/styles/auth-frame.css';

interface AuthFrameProps {
  titleId: string;
  title: string;
  // 제목 아래 가운데 정렬로 보이는 소개.
  lead?: ReactNode;
  leadRole?: 'status';
  // 제목보다 먼저 읽히는 단계·상태 안내.
  above?: ReactNode;
  // 본문 구역 다음에 오는 안내.
  below?: ReactNode;
  children?: ReactNode;
}

// 로그인·가입·인증·동의·연결 해제·초대 화면이 함께 쓰는 틀. 폭·중앙축·제목 크기를 여기서만 정한다(styles/auth-frame.css).
export function AuthFrame({
  titleId,
  title,
  lead,
  leadRole,
  above,
  below,
  children,
}: AuthFrameProps) {
  return (
    <div className="beta-section auth-frame">
      {above}
      <section aria-labelledby={titleId} className="auth-panel">
        <div className="auth-head">
          <h1 id={titleId} className="beta-h2">
            {title}
          </h1>
          {lead ? (
            <p className="beta-lead" role={leadRole}>
              {lead}
            </p>
          ) : null}
        </div>
        {children}
      </section>
      {below}
    </div>
  );
}
