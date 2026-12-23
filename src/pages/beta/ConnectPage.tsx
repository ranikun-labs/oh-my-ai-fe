import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';

import {
  ClaudeConnectorNotes,
  ClaudeConnectorSteps,
  ConnectionPending,
} from '@/components/beta/ClaudeConnectorSteps';
import { DisconnectStartAction } from '@/components/beta/DisconnectStartAction';
import { PageToc } from '@/components/beta/PageToc';
import { RequestExamples } from '@/components/beta/RequestExamples';
import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import {
  CLIENT_SCOPE_TEXT,
  CLIENT_SUPPORT_LABEL,
  CLIENT_SUPPORT_ROWS,
  DEV_AI_AVAILABILITY_ROWS,
  FIRST_REQUESTS,
  V01_FEATURE_AVAILABILITY,
  V01_FEATURE_COPY,
  type FeatureAvailability,
} from '@/constants/availability';
import { MCP_CONNECTION_INFO } from '@/lib/beta-api/connection-info';
import { BETA_ROUTE_PATHS, buildGuideSectionPath } from '@/constants/routes';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { DISCONNECT_CONFIG, isDisconnectReady } from '@/lib/beta-api/disconnect-handoff';
import { googleButtonVisible } from '@/lib/beta-api/google-login';
import { useSignedIn } from '@/lib/beta-api/signed-in';
import '@/styles/guide-look.css';
import '@/styles/guide-look-dark.css';

const TOC = [
  { id: 'add', label: '1. Claude에 등록' },
  { id: 'allow', label: '2. 로그인하고 허용' },
  { id: 'ask', label: '3. 첫 질문 보내기' },
  { id: 'trouble', label: '연결이 안 될 때' },
  { id: 'clients', label: '클라이언트 지원 환경' },
  { id: 'availability', label: '서비스 가용성' },
  { id: 'disconnect', label: '연결 해제' },
] as const;

const DISCONNECT_READY = isDisconnectReady(DISCONNECT_CONFIG);
const CLAUDE_READY = V01_FEATURE_AVAILABILITY === 'available';
const CONNECTION_STATUS = CLAUDE_READY
  ? 'Claude 웹 연결 사용 가능'
  : MCP_CONNECTION_INFO
    ? '연결 정보 공개 · 연결은 확인 중'
    : '연결 준비 중';
const CONNECTION_STAGE = CLAUDE_READY
  ? ''
  : MCP_CONNECTION_INFO
    ? ' 아직 연결을 확인하는 단계예요.'
    : ' V0.1 출시 예정이에요.';

const AVAILABILITY_LABEL: Record<FeatureAvailability | 'unconfirmed', string> = {
  available: '사용 가능',
  preparing: '준비 중',
  unconfirmed: '확인 안 됨',
};

// 단계 숫자. 점은 화면 낭독에만 쓴다.
function StepNumber({ n }: { n: number }) {
  return (
    <span className="look-num">
      {n}
      <span className="look-dot">. </span>
    </span>
  );
}

// `/connect` 등록 → 허용 → 첫 질문이 한 화면에서 이어지는 MCP 연결 안내. 실제 연결 상태 API가 없으므로 모든 상태 설명은 "안내"다. 후보, 미승인.
export function ConnectPage() {
  // 예전 경로(/status, /oauth/disconnect)에서 넘어오면 해당 섹션으로 스크롤한다.
  const { hash } = useLocation();
  const signedIn = useSignedIn();
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView?.();
  }, [hash]);

  return (
    <div className="beta-section guide-look look-connect">
      <section aria-labelledby="connect-title" className="beta-page-head look-top">
        <p className="beta-eyebrow">AI 연결</p>
        <h1 id="connect-title" className="beta-page-title">
          평소 쓰는 AI에 연결해요
        </h1>
        <p className="beta-lead">
          이메일 인증을 마친 계정으로 Dev AI 도구를 Claude에서 연결해요.
          {CONNECTION_STAGE}
        </p>
        <p className="look-state">
          <strong>현재 상태: {CONNECTION_STATUS}</strong>
          다음 행동:{' '}
          {SIGNUP_OPEN
            ? '이메일 인증을 마친 계정이 있으면 아래 1번부터 이어서 해요.'
            : '가입은 준비 중이에요. 이메일 인증을 마친 계정이 있으면 아래 1번부터 이어서 해요.'}
        </p>
        <p className="beta-scope">{CLIENT_SCOPE_TEXT}</p>
        <p className="beta-note">
          이 화면은 연결 방법과 상태 설명만 보여줘요. 실제 연결 상태는 아직 확인할 수 없어요.
        </p>
        {SIGNUP_OPEN && !signedIn ? (
          <p className="beta-note">
            아직 계정이 없으신가요?{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
              회원가입 화면 보기
            </Link>
          </p>
        ) : null}
      </section>

      <div className="beta-doc">
        <PageToc label="연결 안내 목차" items={TOC} />
        <div className="beta-doc-body">
          <section id="add" aria-labelledby="add-title" className="beta-panel look-now">
            <h2 id="add-title" className="beta-h2">
              <StepNumber n={1} />
              <span>Claude에 등록해요</span>
            </h2>
            <p className="beta-note">아래 두 값을 Claude 웹의 커스텀 커넥터에 넣어요.</p>
            <p>이미 등록했다면 Claude에서 연결(Connect)을 다시 눌러요.</p>
            <ConnectionPending />
            <ol className="connect-steps">
              <ClaudeConnectorSteps button />
            </ol>
            <ClaudeConnectorNotes />
          </section>

          <section id="allow" aria-labelledby="allow-title" className="beta-panel look-next">
            <h2 id="allow-title" className="beta-h2">
              <StepNumber n={2} />
              <span>로그인하고 허용해요</span>
            </h2>
            <p>
              Claude에서 연결을 누르면 Dev AI 로그인 화면이 열려요. 로그인한 뒤 요청 앱과 허용
              범위를 확인하고 허용해요. 로그인한 뒤 10분 안에 허용해야 해요. 등록만으로는 연결이
              끝나지 않아요.
            </p>
            {googleButtonVisible() ? (
              <p>
                Google로 가입했다면 Google로 로그인하고, 계정 이메일로 받은 코드를 한 번 확인해요.
              </p>
            ) : null}
          </section>

          <section id="ask" aria-labelledby="ask-title" className="beta-panel look-next">
            <h2 id="ask-title" className="beta-h2">
              <StepNumber n={3} />
              <span>첫 질문을 보내요</span>
            </h2>
            {CLAUDE_READY ? null : (
              <p className="beta-note">{V01_FEATURE_COPY[V01_FEATURE_AVAILABILITY].listNote}</p>
            )}
            <p>Claude로 돌아가 새 대화를 열고, 확인하고 싶은 글과 함께 아래 문장을 보내 보세요.</p>
            <RequestExamples requests={FIRST_REQUESTS} />
            <p>Claude 대화에서 Dev AI 도구가 한 번 호출되면 연결이 끝난 것으로 봐요.</p>
            <p>
              <Link className="beta-link" to={buildGuideSectionPath('general')}>
                더 많은 요청 예시 보기
              </Link>
            </p>
          </section>

          <div className="look-zone">
            <section id="trouble" aria-labelledby="trouble-title" className="beta-panel">
              <h2 id="trouble-title" className="beta-h2">
                연결이 안 될 때
              </h2>
              <ServiceErrorGuidance kind="unavailable" />
              <ServiceErrorGuidance kind="unauthorized" />
            </section>

            <section id="clients" aria-labelledby="support-title" className="beta-panel">
              <h2 id="support-title" className="beta-h2">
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
              <p className="beta-note">
                {CLAUDE_READY
                  ? ''
                  : 'Claude 웹 연결은 문서로만 확인했고, 이 Beta에서는 아직 검증하지 않았어요. '}
                준비 중인 AI는 서버 주소를 직접 등록해도 지금은 연결되지 않아요.
              </p>
              <p className="beta-note">
                파일 작업·Hook·Worker·세션 관제는 이 연결에 포함되지 않아요.
              </p>
            </section>

            <section id="availability" aria-labelledby="availability-title" className="beta-panel">
              <h2 id="availability-title" className="beta-h2">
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
          </div>
          <section id="disconnect" aria-labelledby="disconnect-title" className="beta-panel">
            <h2 id="disconnect-title" className="beta-h2">
              연결 해제
            </h2>
            <dl className="beta-faq">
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
              <p className="look-warn">
                버튼을 누른 뒤 오류가 나오면 해제가 끝난 것이 아니에요. 허용한 권한이 그대로 남아
                있어요.
              </p>
            ) : null}
            <DisconnectStartAction />
          </section>
        </div>
      </div>
    </div>
  );
}
