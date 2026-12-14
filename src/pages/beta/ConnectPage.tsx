import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';

import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import {
  CLIENT_SUPPORT_LABEL,
  CLIENT_SUPPORT_ROWS,
  CONNECTION_STATE_GUIDE,
  DEV_AI_AVAILABILITY_ROWS,
  LOCAL_HARNESS_DOCS_URL,
  MCP_COLD_START_MINUTES,
  type FeatureAvailability,
} from '@/constants/availability';
import { BETA_API_ENDPOINTS } from '@/constants/beta-api';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';

const AVAILABILITY_LABEL: Record<FeatureAvailability | 'unconfirmed', string> = {
  available: '사용 가능',
  preparing: '준비 중',
  unconfirmed: '확인 안 됨',
};

// `/connect` MCP 연결 안내. 실제 연결 상태 API가 없으므로 모든 상태 설명은 "안내"다. 후보, 미승인.
export function ConnectPage() {
  // 예전 경로(/status, /oauth/disconnect)에서 넘어오면 해당 섹션으로 스크롤한다.
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView?.();
  }, [hash]);

  return (
    <div className="beta-section">
      <JourneyStepper current={4} />
      <section aria-labelledby="connect-title" className="beta-panel">
        <p className="beta-state">
          <strong>현재 상태: 연결 준비 중</strong>
          다음 행동: 서버 주소와 권한 허용이 열리면 설정을 복사해 Claude에 등록해요.
        </p>
        <span className="beta-pill">Remote MCP · Beta</span>
        <h1 id="connect-title" className="beta-h2">
          Remote MCP 연결
        </h1>
        <p className="beta-lead">승인된 계정에 문서 찾기 도구 1개를 연결해요.</p>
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
          서버가 쉬고 있다가 깨어나는 데 약 {MCP_COLD_START_MINUTES}분 걸릴 수 있어요. 그동안 서버
          준비 중 안내가 나오면 잠시 뒤 다시 시도하세요.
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
            권한 허용: 허용 범위(문서 찾기 1개)를 확인하고 허용해요.{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.oauthConsent}>
              동의 안내 보기
            </Link>
          </li>
          <li>
            연결 해제: 더 이상 쓰지 않을 때 Claude에서 도구 연결을 끊어요.{' '}
            <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
              연결 해제 방법 보기
            </Link>
          </li>
        </ol>
        <p className="beta-note">서버 주소와 로그인 연결은 아직 준비 중이에요.</p>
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
        <div className="beta-state">
          <strong>등록 완료</strong>
          <span>설정을 저장한 상태예요. 아직 호출이 확인되지 않았어요.</span>
          <strong>첫 호출 성공</strong>
          <span>실제 응답을 받은 뒤에만 표시해요.</span>
        </div>
      </section>

      <ServiceErrorGuidance kind="unavailable" />

      <section id="availability" aria-labelledby="availability-title" className="beta-panel">
        <h2 id="availability-title" className="beta-h3">
          서비스 가용성
        </h2>
        <p className="beta-note">
          이 표는 운영자가 직접 관리하는 값이에요. 실시간 상태가 아니에요.
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table className="beta-table beta-avail-table">
            <caption className="beta-sr-only">항목별 가용성 상태</caption>
            <thead>
              <tr>
                <th scope="col">항목</th>
                <th scope="col">상태</th>
                <th scope="col">설명</th>
              </tr>
            </thead>
            <tbody>
              {DEV_AI_AVAILABILITY_ROWS.map((row) => (
                <tr key={row.item}>
                  <th scope="row">{row.item}</th>
                  <td>
                    <span className={`beta-status beta-status-${row.status}`}>
                      {AVAILABILITY_LABEL[row.status]}
                    </span>
                  </td>
                  <td>{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="disconnect" aria-labelledby="disconnect-title" className="beta-panel">
        <h2 id="disconnect-title" className="beta-h3">
          연결 해제
        </h2>
        <p>
          연결을 해제하면 Claude에서 문서 찾기 도구를 더 이상 호출할 수 없어요. 해제 실행은 로그인
          연결이 열린 뒤 이 화면에서 할 수 있어요. 지금은 실행할 수 없어요.
        </p>
        <p className="beta-note">
          재연결: 연결이 끊기면 설정을 다시 등록해요. 재연결도 로그인 연결이 열린 뒤 가능해요.
        </p>
        <button type="button" className="beta-btn beta-btn-second" disabled>
          연결 해제 · 준비 중
        </button>
        <ServiceErrorGuidance kind="unauthorized" />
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
