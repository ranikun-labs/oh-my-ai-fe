import type { ReactNode } from 'react';

import '@/styles/auth-frame.css';

interface AuthFrameProps {
  titleId: string;
  // 화면이 통째로 바뀔 때 제목으로 포커스를 옮길 수 있게 한다.
  titleFocusable?: boolean;
  title: string;
  // 제목 아래 가운데 정렬로 보이는 소개.
  lead?: ReactNode;
  leadRole?: 'status';
  // 제목 바로 아래 한 줄로 보이는 단계.
  step?: ReactNode;
  // 본문 구역 다음에 오는 안내.
  below?: ReactNode;
  // 가입·재인증·연결 해제 흐름 화면. 제목을 왼쪽에 두고 흐름 전용 간격·버튼 높이를 켠다(styles/auth-frame.css .auth-flow).
  flow?: boolean;
  children?: ReactNode;
}

// 로그인·가입·인증·동의·연결 해제·초대 화면이 함께 쓰는 틀. 폭·중앙축·제목 크기를 여기서만 정한다(styles/auth-frame.css).
export function AuthFrame({
  titleId,
  titleFocusable,
  title,
  lead,
  leadRole,
  step,
  below,
  flow = false,
  children,
}: AuthFrameProps) {
  return (
    <div className={flow ? 'beta-section auth-frame auth-flow' : 'beta-section auth-frame'}>
      <section aria-labelledby={titleId} className="auth-panel">
        <div className="auth-head">
          <h1 id={titleId} className="beta-h2" tabIndex={titleFocusable ? -1 : undefined}>
            {title}
          </h1>
          {step}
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
