import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';

import { ClaudeConnectionInfo } from '@/components/beta/ClaudeConnectionInfo';
import { ClaudeConnectorNotes, ClaudeConnectorSteps } from '@/components/beta/ClaudeConnectorSteps';
import { DisconnectStartAction } from '@/components/beta/DisconnectStartAction';
import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import {
  CLIENT_SCOPE_TEXT,
  CLIENT_SUPPORT_LABEL,
  CLIENT_SUPPORT_ROWS,
  CONNECTION_STATE_GUIDE,
  DEV_AI_AVAILABILITY_ROWS,
  type FeatureAvailability,
} from '@/constants/availability';
import { MCP_CONNECTION_INFO } from '@/lib/beta-api/connection-info';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { DISCONNECT_CONFIG, isDisconnectReady } from '@/lib/beta-api/disconnect-handoff';

const DISCONNECT_READY = isDisconnectReady(DISCONNECT_CONFIG);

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
      <section aria-labelledby="connect-title" className="beta-panel">
        <p className="beta-state">
          <strong>
            현재 상태: {MCP_CONNECTION_INFO ? '연결 정보 공개 · 연결은 확인 중' : '연결 준비 중'}
          </strong>
          다음 행동:{' '}
          {SIGNUP_OPEN
            ? '가입하고 이메일 인증을 마친 뒤 로그인하고, Claude에 등록해요.'
            : '가입은 준비 중이에요. 이메일 인증을 마친 계정이 있으면 로그인하고, Claude에 등록해요.'}
        </p>
        <p className="beta-eyebrow">AI 연결</p>
        <h1 id="connect-title" className="beta-page-title">
          평소 쓰는 AI에 연결해요
        </h1>
        <p className="beta-lead">
          이메일 인증을 마친 계정으로 Dev AI 도구를 Claude에서 연결해요.{' '}
          {MCP_CONNECTION_INFO ? '아직 연결을 확인하는 단계예요.' : 'V0.1 출시 예정이에요.'}
        </p>
        <p className="beta-scope">{CLIENT_SCOPE_TEXT}</p>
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
            Claude 웹: 커스텀 커넥터에 서버 주소와 클라이언트 ID를 넣는 방식이 문서상 가능해요. 이
            Beta에서는 아직 검증하지 않았어요.
          </li>
          <li>
            Claude Code·Codex·ChatGPT: 준비 중이에요. 서버 주소를 직접 등록해도 지금은 연결되지
            않아요.
          </li>
          <li>
            {SIGNUP_OPEN
              ? '연결하려면 먼저 가입하고 이메일 인증을 마쳐야 해요.'
              : '연결하려면 이메일 인증을 마친 계정이 있어야 해요. 새 가입은 준비 중이에요.'}
          </li>
        </ul>
        <ol className="connect-steps">
          <ClaudeConnectorSteps />
        </ol>
        <ClaudeConnectorNotes />
        <p className="beta-note">서버 오류가 나오면 잠시 뒤 다시 시도해 주세요.</p>
      </section>

      <section aria-labelledby="onboard-title" className="beta-panel">
        <h2 id="onboard-title" className="beta-h3">
          연결 순서: 등록 → 권한 허용 → 첫 호출
        </h2>
        <ol className="connect-steps">
          <li>
            서버 등록: 위 순서대로 Claude 웹의 커스텀 커넥터에 아래 서버 주소와 클라이언트 ID를
            넣어요.
            <ClaudeConnectionInfo />
          </li>
          <li>
            권한 허용: 허용 범위를 확인하고 허용해요.{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.oauthConsent}>
              동의 안내 보기
            </Link>
          </li>
          <li>첫 호출 확인: Claude 대화에서 도구가 한 번 호출되면 연결이 끝난 것으로 봐요.</li>
        </ol>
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
        <p className="beta-note">파일 작업·Hook·Worker·세션 관제는 이 연결에 포함되지 않아요.</p>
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
        <dl className="beta-kv">
          <dt>Claude에서 제거</dt>
          <dd>
            Claude 설정에서 Dev AI를 지우면 Claude가 더 이상 Dev AI 도구를 호출하지 않아요. 이
            동작은 지금도 직접 할 수 있어요.
          </dd>
          <dt>Dev AI 권한 폐기</dt>
          <dd>
            {DISCONNECT_READY
              ? 'Dev AI 서버에서 허용한 권한을 폐기하는 절차예요. 아래 버튼으로 시작해요.'
              : 'Dev AI 권한을 직접 끊는 기능은 준비 중이에요. 궁금한 점은 문의해 주세요.'}
          </dd>
        </dl>
        <p className="beta-note">
          재연결: Claude에서 지운 뒤 다시 쓰려면{' '}
          {MCP_CONNECTION_INFO
            ? 'Dev AI를 다시 등록하고 같은 계정으로 로그인해요.'
            : '로그인 연결이 열린 뒤 Dev AI를 다시 등록해요.'}
        </p>
        {DISCONNECT_READY ? (
          <p className="beta-note">
            버튼을 누른 뒤 오류가 나오면 해제가 끝난 것이 아니에요. 허용한 권한이 그대로 남아
            있어요.
          </p>
        ) : null}
        <DisconnectStartAction />
        <ServiceErrorGuidance kind="unauthorized" />
      </section>

      <section aria-labelledby="guide-link-title" className="beta-panel">
        <h2 id="guide-link-title" className="beta-h3">
          연결 전에 가이드 읽기
        </h2>
        <div className="beta-row">
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.guide}>
            사용 가이드 보기
          </Link>
          {SIGNUP_OPEN ? (
            <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
              회원가입 화면 보기
            </Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
