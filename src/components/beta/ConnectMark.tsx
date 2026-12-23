// 연결하는 앱과 Dev AI를 나란히 보이는 장식. 로그인과 연결 허용 화면이 함께 쓴다.
// 뜻은 제목이 전하므로 읽어 주지 않는다. 제목 위에 보이는 순서와 음영은 styles/auth-frame.css가 정한다.
// 앱 쪽은 로고를 쓰지 않고 이름 글자만 둔다.
export function ConnectMark({ app }: { app: string }) {
  return (
    <div className="connect-mark" aria-hidden="true">
      <span className="connect-tile">
        <b>{app}</b>
      </span>
      <i />
      <span className="connect-tile connect-tile-devai">
        <DevAiFace />
        <b>Dev AI</b>
      </span>
    </div>
  );
}

// 점검표를 뜻하는 임시 그림. 위는 밝고 아래는 어두운 면으로 두께를 보인다.
function DevAiFace() {
  return (
    <svg viewBox="0 0 72 72" focusable="false">
      <defs>
        <linearGradient id="connect-face" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="face-light" />
          <stop offset="0.55" className="face-base" />
          <stop offset="1" className="face-dark" />
        </linearGradient>
      </defs>
      <rect width="72" height="72" rx="18" className="face-edge" />
      <rect width="72" height="69" rx="18" fill="url(#connect-face)" />
      <path d="M1.5 18A16.5 16.5 0 0 1 18 1.5h36A16.5 16.5 0 0 1 70.5 18" className="face-shine" />
      <path d="m20 17 4 4 7-8M37 17h15M20 32l4 4 7-8M37 32h15" className="face-sign" />
    </svg>
  );
}
