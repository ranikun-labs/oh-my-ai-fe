import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';

import { ClaudeConnectorNotes, ClaudeConnectorSteps } from '@/components/beta/ClaudeConnectorSteps';
import { DisconnectStartAction } from '@/components/beta/DisconnectStartAction';
import { OFFICIAL_APPS_COPY } from '@/constants/official-apps-copy';
import { hubCandidate } from '@/constants/document-hub-candidates';
import { PUBLISHED_COPY } from '@/constants/document-hub-copy';
import { PageToc } from '@/components/beta/PageToc';
import { RequestExamples } from '@/components/beta/RequestExamples';
import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import {
  ACCOUNT_AVAILABILITY,
  BETA_APPLICATION_AVAILABILITY,
  CLIENT_SCOPE_TEXT,
  CLIENT_SUPPORT_LABEL,
  CLIENT_SUPPORT_ROWS,
  FIRST_REQUESTS,
  V01_FEATURE_AVAILABILITY,
  V01_FEATURE_COPY,
} from '@/constants/availability';
import { CLAUDE_CONNECTORS_URL } from '@/constants/claude-links';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { MCP_CONNECTION_INFO } from '@/lib/beta-api/connection-info';
import { BETA_ROUTE_PATHS, buildGuideSectionPath } from '@/constants/routes';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { DISCONNECT_CONFIG, isDisconnectReady } from '@/lib/beta-api/disconnect-handoff';
import { googleButtonVisible } from '@/lib/beta-api/google-login';
import { useSignedIn } from '@/lib/beta-api/signed-in';
import '@/styles/guide-look.css';
import '@/styles/guide-look-dark.css';

const TOC = [
  { id: 'add', label: '1단계 Claude에 등록' },
  { id: 'allow', label: '2단계 로그인하고 허용' },
  { id: 'ask', label: '3단계 첫 질문 보내기' },
  { id: 'trouble', label: '연결이 안 될 때' },
  { id: 'availability', label: '지원하는 AI' },
  { id: 'disconnect', label: '연결 해제' },
] as const;

const DISCONNECT_READY = isDisconnectReady(DISCONNECT_CONFIG);
const CLAUDE_READY = V01_FEATURE_AVAILABILITY === 'available';
const LOGIN_READY = ACCOUNT_AVAILABILITY === 'available';
// 지금 연결할 수 있는지. 쓸 수 있는 빌드는 범위 문장이 말하므로 따로 말하지 않는다.
const CONNECTION_STAGE = CLAUDE_READY
  ? null
  : MCP_CONNECTION_INFO
    ? '연결 정보는 공개했고, 실제로 연결되는지는 아직 확인하고 있어요.'
    : 'Claude 연결은 준비 중이에요.';
// 가이드도 쓰는 CLIENT_SCOPE_TEXT는 바꾸지 않는다. 실제로 연결할 수 있는 빌드에서만 이 화면의 문장을 쓴다.
const SCOPE_TEXT = CLAUDE_READY
  ? '지금은 Claude 웹에서만 연결할 수 있어요. Claude Code·Codex·ChatGPT는 준비 중이에요.'
  : CLIENT_SCOPE_TEXT;

// 큰 단계 표시. 안쪽 등록 순서의 번호와 헷갈리지 않게 "단계"를 함께 적는다.
function StepNumber({ n }: { n: number }) {
  return (
    <span className="look-num">
      {n}
      <span className="look-num-unit">단계 </span>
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
    // 합쳐지기 전의 #clients로 온 사람은 같은 표가 있는 곳으로 보낸다.
    const id = hash === '#clients' ? 'availability' : hash.slice(1);
    document.getElementById(id)?.scrollIntoView?.();
  }, [hash]);

  return (
    <div className="beta-section guide-look look-connect">
      <section aria-labelledby="connect-title" className="beta-page-head look-top">
        <p className="beta-eyebrow">AI 연결</p>
        <h1 id="connect-title" className="beta-page-title">
          평소 쓰는 AI에 연결해요
        </h1>
        <p className="beta-lead">이메일 인증을 마친 계정으로 Dev AI 도구를 Claude에서 연결해요.</p>
        {CONNECTION_STAGE ? <p className="beta-scope">{CONNECTION_STAGE}</p> : null}
        <p className="beta-scope">
          {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && DISCONNECT_READY
            ? OFFICIAL_APPS_COPY.scope
            : SCOPE_TEXT}
        </p>
        {LOGIN_READY ? null : <p className="beta-note">가입과 로그인은 준비 중이에요.</p>}
        {LOGIN_READY && !SIGNUP_OPEN ? (
          <p className="beta-note">
            가입은 준비 중이에요. 지금은 이미 만든 계정으로만 로그인할 수 있어요.
          </p>
        ) : null}
        {SIGNUP_OPEN && !signedIn ? (
          <p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
              아직 계정이 없다면 회원가입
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
            {/* 연결을 누르다 가입한 사람은 이미 등록했다. 다시 등록하지 않게 순서보다 먼저 알린다. */}
            <p>이미 등록했다면 Claude에서 연결(Connect)을 다시 눌러요.</p>
            <ol className="connect-steps">
              <ClaudeConnectorSteps connectPage />
            </ol>
            <ClaudeConnectorNotes />
          </section>

          <section id="allow" aria-labelledby="allow-title" className="beta-panel look-next">
            <h2 id="allow-title" className="beta-h2">
              <StepNumber n={2} />
              <span>로그인하고 허용해요</span>
            </h2>
            <p>
              열린 화면에서 Dev AI에 로그인하고, 요청 앱과 허용 범위를 확인한 뒤 허용해요. 로그인한
              뒤 10분 안에 허용해야 해요. 등록만으로는 연결이 끝나지 않아요.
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
            <p>
              Claude 대화에서 Dev AI 도구가 한 번 호출되면 연결이 끝난 것으로 봐요. 이 화면은 연결
              방법만 안내하고, 실제 연결 상태는 아직 확인할 수 없어요.
            </p>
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

            <section id="availability" aria-labelledby="support-title" className="beta-panel">
              <h2 id="support-title" className="beta-h2">
                지원하는 AI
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
              {BETA_APPLICATION_AVAILABILITY === 'available' ? (
                <p className="beta-note">무료 베타 신청은 지금 받고 있어요.</p>
              ) : null}
              {SIGNUP_OPEN ? (
                <p className="beta-note">Dev AI 가입과 로그인은 지금 할 수 있어요.</p>
              ) : null}
              {CLAUDE_READY ? null : (
                <p className="beta-note">
                  Claude 웹 연결은 문서로만 확인했고, 이 Beta에서는 아직 검증하지 않았어요.
                </p>
              )}
              <p className="beta-note">
                여기 적힌 상태는 운영자가 직접 관리하는 값이에요. 실시간 상태가 아니에요.
              </p>
              <p className="beta-note">
                {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && DISCONNECT_READY
                  ? OFFICIAL_APPS_COPY.preparing
                  : '준비 중인 AI는 서버 주소를 직접 등록해도 지금은 연결되지 않아요.'}
              </p>
              <p className="beta-note">
                파일 작업·Hook·Worker·세션 관제는 이 연결에 포함되지 않아요.
              </p>
            </section>
          </div>
          <section id="disconnect" aria-labelledby="disconnect-title" className="beta-panel">
            <h2 id="disconnect-title" className="beta-h2">
              연결 해제
            </h2>
            {DISCONNECT_READY ? (
              <p>
                {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
                  ? OFFICIAL_APPS_COPY.twoPlaces
                  : '두 곳에서 따로 끊어요. Claude에서 제거해도 Dev AI에 허용한 권한은 남아요.'}
              </p>
            ) : null}
            <dl className="beta-faq">
              <dt>Claude에서 제거</dt>
              <dd>
                <p>
                  {import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true'
                    ? hubCandidate('connectRemove')
                    : PUBLISHED_COPY.connectRemove}
                </p>
                {DISCONNECT_READY ? null : (
                  <p>
                    <a
                      className="beta-link"
                      href={CLAUDE_CONNECTORS_URL}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Claude 커넥터 설정 열기(새 탭)
                    </a>
                  </p>
                )}
                <p>
                  {MCP_CONNECTION_INFO
                    ? '다시 쓰려면 Dev AI를 다시 등록하고 같은 계정으로 로그인해요.'
                    : '다시 쓰려면 로그인 연결이 열린 뒤 Dev AI를 다시 등록해요.'}
                </p>
              </dd>
              {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && DISCONNECT_READY ? (
                <>
                  <dt>{OFFICIAL_APPS_COPY.chatgptTitle}</dt>
                  <dd>{OFFICIAL_APPS_COPY.chatgptRemove}</dd>
                </>
              ) : null}
              <dt>Dev AI 권한 폐기</dt>
              <dd>
                {DISCONNECT_READY
                  ? 'Dev AI 서버에서 허용한 권한을 폐기해요.'
                  : `Dev AI 권한을 직접 끊는 기능은 준비 중이에요. Claude에서 제거해도 Dev AI에 허용한 권한이 바로 없어지지는 않아요. 궁금한 점은 ${PRIVACY_NOTICE.generalContactChannel}으로 문의해 주세요.`}
                <DisconnectStartAction />
              </dd>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
