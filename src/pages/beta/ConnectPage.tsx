import { Link } from 'react-router';

import {
  CLIENT_SUPPORT_LABEL,
  CLIENT_SUPPORT_ROWS,
  CONNECTION_STATE_GUIDE,
  LOCAL_HARNESS_DOCS_URL,
} from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// `/connect` MCP 연결 안내. 실제 연결 상태 API가 없으므로 모든 상태 설명은 "안내"다. 후보, 미승인.
export function ConnectPage() {
  return (
    <div className="beta-section">
      <section aria-labelledby="connect-title" className="beta-panel">
        <span className="beta-pill">Remote MCP · Beta</span>
        <h1 id="connect-title" className="beta-h2">
          Remote MCP 연결
        </h1>
        <p className="beta-lead">
          승인된 계정에 문서 찾기 도구 1개(<code className="beta-code">knowledge_resolve</code>)를
          연결해요.
        </p>
        <p className="beta-note">
          이 화면은 연결 방법과 상태 설명만 보여줘요. 실제 연결 상태는 아직 확인할 수 없어요.
        </p>
      </section>

      <section aria-labelledby="support-title" className="beta-panel">
        <h2 id="support-title" className="beta-h3">
          클라이언트 지원 환경
        </h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="beta-table">
            <caption className="beta-sr-only">클라이언트별 지원 상태</caption>
            <thead>
              <tr>
                <th scope="col">클라이언트</th>
                <th scope="col">상태</th>
              </tr>
            </thead>
            <tbody>
              {CLIENT_SUPPORT_ROWS.map((row) => (
                <tr key={row.client}>
                  <th scope="row">{row.client}</th>
                  <td>
                    <span className={`beta-status beta-status-${row.status}`}>
                      {CLIENT_SUPPORT_LABEL[row.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="beta-note">Hook·파일 작업·Worker·세션 관제는 Local Harness 전용이에요.</p>
      </section>

      <section aria-labelledby="state-title" className="beta-panel">
        <h2 id="state-title" className="beta-h3">
          연결 단계 안내
        </h2>
        <p className="beta-note">예시 설명이에요. 실제 계정 상태가 아니에요.</p>
        <ul className="beta-list">
          {CONNECTION_STATE_GUIDE.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="local-title" className="beta-panel">
        <h2 id="local-title" className="beta-h3">
          Local Harness로 먼저 시작하기
        </h2>
        <div className="beta-row">
          <a
            className="beta-btn beta-btn-primary"
            href={LOCAL_HARNESS_DOCS_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            Local Harness 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
          </a>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.beta}>
            무료 베타 신청 안내
          </Link>
        </div>
      </section>
    </div>
  );
}
