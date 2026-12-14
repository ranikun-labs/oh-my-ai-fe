import { Link } from 'react-router';

import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import {
  CLIENT_SUPPORT_LABEL,
  CLIENT_SUPPORT_ROWS,
  CONNECTION_STATE_GUIDE,
  LOCAL_HARNESS_DOCS_URL,
  MCP_COLD_START_MINUTES,
} from '@/constants/availability';
import { BETA_API_ENDPOINTS } from '@/constants/beta-api';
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

      <section aria-labelledby="howto-title" className="beta-panel">
        <h2 id="howto-title" className="beta-h3">
          Claude에 연결하는 방법
        </h2>
        <ul className="beta-list">
          <li>
            Claude 웹: 원격 MCP 서버 추가 방식이 문서상 가능해요. 이 Beta에서는 아직 검증하지
            않았어요.
          </li>
          <li>
            Claude Code: 원격 MCP 서버 등록 방식이 문서상 가능해요. 이 Beta에서는 아직 검증하지
            않았어요.
          </li>
          <li>Codex: 연결이 되는지 아직 확인하지 않았어요.</li>
          <li>ChatGPT 웹: 이 Beta에서는 차단돼 있어서 연결할 수 없어요.</li>
          <li>서버 주소와 연결 승인은 베타 승인 후 안내해요.</li>
        </ul>
        <p className="beta-note">
          서버가 쉬고 있다가 깨어나는 데 약 {MCP_COLD_START_MINUTES}분 걸릴 수 있어요. 그동안 503이
          나오면 잠시 뒤 다시 시도하세요.
        </p>
      </section>

      <section aria-labelledby="onboard-title" className="beta-panel">
        <h2 id="onboard-title" className="beta-h3">
          연결 순서
        </h2>
        <ol className="beta-list">
          <li>
            서버 주소 복사
            <p className="beta-field">
              <code className="beta-code">{BETA_API_ENDPOINTS.mcpServerUrl ?? '준비 중'}</code>
            </p>
            <button type="button" className="beta-btn beta-btn-second" disabled>
              주소 복사 · 준비 중
            </button>
          </li>
          <li>
            OAuth 동의: 허용 범위(문서 찾기 1개)를 확인하고 허용해요.{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.oauthConsent}>
              동의 안내 보기
            </Link>
          </li>
          <li>
            연결 해제: 더 이상 쓰지 않을 때 Claude에서 도구 연결을 끊어요.{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.oauthDisconnect}>
              연결 해제 방법 보기
            </Link>
          </li>
        </ol>
        <p className="beta-note">서버 주소와 OAuth 로그인은 아직 준비 중이에요.</p>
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

      <ServiceErrorGuidance kind="unavailable" />
      <ServiceErrorGuidance kind="unauthorized" />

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
