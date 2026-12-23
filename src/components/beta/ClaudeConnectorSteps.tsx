import { ClaudeConnectionInfo } from '@/components/beta/ClaudeConnectionInfo';
import { CLAUDE_CONNECTORS_URL } from '@/constants/claude-links';
import { MCP_CONNECTION_INFO } from '@/lib/beta-api/connection-info';

// Claude 웹 커스텀 커넥터 등록 순서. 가이드와 연결 화면이 같은 순서를 쓴다. <ol> 안에 넣는다.
// 복사할 값은 그 값을 넣는 단계 안에 둔다. 값이 아직 없는 빌드에서는 ConnectionPending이 준비 중임을 알린다.
// 근거: Anthropic 도움말 11175166(2026-12-22 확인). 한국어 메뉴의 실제 표기는 확인하지 못해 영어 이름을 함께 적는다.

// 값이 있는 빌드에서만 단계 안에 값이 보인다.
const BELOW = MCP_CONNECTION_INFO ? '아래 ' : '';

// button을 켜면 설정 열기 링크를 버튼 모양으로 보인다.
export function ClaudeConnectorSteps({ button = false }: { button?: boolean }) {
  return (
    <>
      <li>
        Claude 웹의 커넥터 설정에서 추가(Add)를 누르고 커스텀 커넥터(Custom connector)를 골라요.{' '}
        <a
          className={button ? 'beta-btn beta-btn-primary look-go' : 'beta-link'}
          href={CLAUDE_CONNECTORS_URL}
          target="_blank"
          rel="noreferrer"
        >
          Claude 커넥터 설정 열기(새 탭)
        </a>
      </li>
      <li>
        {BELOW}서버 주소를 넣고 계속(Continue)을 눌러요. 이름을 물으면 “Dev AI”로 적어요.
        {MCP_CONNECTION_INFO ? <ClaudeConnectionInfo only="서버 주소" /> : null}
      </li>
      <li>
        로그인 방식에서 OAuth를 고르고 “직접 등록한 OAuth 클라이언트(Your own OAuth client)”를
        선택해요. {BELOW}클라이언트 ID를 넣고, 보안 비밀번호(Client Secret) 칸은 비워 둬요.
        {MCP_CONNECTION_INFO ? <ClaudeConnectionInfo only="클라이언트 ID" /> : null}
      </li>
      <li>추가(Add)한 뒤 연결(Connect)을 누르고, Dev AI에 로그인해 권한을 허용해요.</li>
    </>
  );
}

export function ConnectionPending() {
  return MCP_CONNECTION_INFO ? null : <ClaudeConnectionInfo />;
}

export function ClaudeConnectorNotes() {
  return (
    <>
      <p className="look-warn">
        서버 주소와 클라이언트 ID를 둘 다 넣어야 연결돼요. 화면 표기는 다를 수 있어요.
      </p>
      <p className="beta-note">
        Claude 무료 계정은 커스텀 커넥터를 1개까지만 추가할 수 있고, 팀·기업 계정은 관리자가 먼저
        추가해야 해요.
      </p>
    </>
  );
}
