// Claude 커스텀 커넥터에 넣는 연결 정보(서버 주소 + 클라이언트 ID). 두 값 모두 공개 값이며 비밀값이 아니다.
// 서버는 미리 등록한 클라이언트만 받으므로 둘 중 하나라도 없으면 연결할 수 없다. 그래서 둘을 한 묶음으로만 내보낸다.
import { MCP_SERVER_URL } from '@/lib/beta-api';
import { DISCONNECT_CLIENT_ID, isValidDisconnectValue } from '@/lib/beta-api/disconnect-handoff';

export interface McpConnectionInfo {
  serverUrl: string;
  clientId: string;
}

export function resolveMcpConnectionInfo(
  serverUrl: string | null,
  clientId: string | null,
): McpConnectionInfo | null {
  if (!serverUrl || !isValidDisconnectValue(clientId)) return null;
  return { serverUrl, clientId };
}

// 클라이언트 ID는 연결 해제가 쓰는 값과 같다(서버 OAUTH_CLIENT_ID). 값이 갈라지지 않게 한 상수만 읽는다.
export const MCP_CONNECTION_INFO = resolveMcpConnectionInfo(MCP_SERVER_URL, DISCONNECT_CLIENT_ID);
