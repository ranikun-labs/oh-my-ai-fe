// 연결을 끊을 앱 고르기의 이름과 문구(RPL-605). 스위치가 켜진 빌드에서만 참조한다.
// 호출부는 import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' 를 그 자리에서 비교해 고른다.
// 꺼진 빌드에는 이 파일의 한글 문구가 남지 않아야 한다(번들 검사: scripts/check-official-apps-off-bundle.mjs).
import {
  DEFAULT_CLIENT_ID,
  DIRECT_CHATGPT_ID,
  OFFICIAL_CLIENT_URLS,
} from '@/lib/beta-api/client-apps';

export const DISCONNECT_APPS = [
  { clientId: OFFICIAL_CLIENT_URLS[1], name: 'ChatGPT' },
  { clientId: OFFICIAL_CLIENT_URLS[0], name: 'Claude' },
  { clientId: DEFAULT_CLIENT_ID, name: 'Claude (클라이언트 ID를 직접 넣음)' },
  { clientId: DIRECT_CHATGPT_ID, name: 'ChatGPT (클라이언트 ID를 직접 넣음)' },
] as const;

// 화면에는 이름만 보이고 주소는 보이지 않는다. 목록에 없으면 null이다.
export const disconnectAppName = (clientId: string | null | undefined): string | null =>
  DISCONNECT_APPS.find((app) => app.clientId === clientId)?.name ?? null;

export const OFFICIAL_APPS_COPY = {
  legend: '연결을 끊을 앱',
  hint: '연결할 때 클라이언트 ID를 넣었다면 “클라이언트 ID를 직접 넣음”이 붙은 쪽을 고르세요. 잘 모르겠으면 두 가지를 차례로 끊으세요. 연결한 적 없는 앱을 골라도 다른 연결은 그대로예요.',
  pickFirst: '끊을 앱을 먼저 골라 주세요.',
  confirm: ' 연결을 끊을까요? 다른 앱의 연결은 그대로예요.',
  // 스위치는 해제만 연다. ChatGPT 연결이 열렸다고 적지 않고, 이미 연결한 사람이 끊을 곳만 알린다.
  scope:
    '지금은 Claude 웹에 연결하는 방법만 안내해요. Claude Code·Codex·ChatGPT에 연결하는 방법은 준비 중이에요. ChatGPT에 이미 연결했다면 아래 “연결 해제”에서 끊을 수 있어요.',
  preparing:
    '준비 중은 연결하는 방법을 아직 안내하지 않는다는 뜻이에요. 이미 연결한 ChatGPT는 아래에서 끊을 수 있어요.',
  // ChatGPT의 메뉴 이름은 확인하지 못해 넓게 적는다.
  chatgptTitle: 'ChatGPT에서 제거',
  chatgptRemove:
    'ChatGPT 설정의 앱 목록에서 Dev AI 연결을 해제해요. 메뉴 이름은 다를 수 있어요. 여기서 해제해도 Dev AI에 허용한 권한은 남으니 아래에서 따로 끊어 주세요.',
  twoPlaces: '두 곳에서 따로 끊어요. AI 앱에서 제거해도 Dev AI에 허용한 권한은 남아요.',
  serverError: ' 이때는 고른 앱의 연결을 지금 끊을 수 없는 것일 수 있어요.',
  refused: '지금은 이 앱의 연결을 끊을 수 없어요. 허용한 권한은 그대로 남아 있어요.',
  login: ' 연결을 끊으려면 로그인해 주세요.',
  accountPick: '끊을 앱을 고른 뒤 계속해 주세요. 아직 끊기지 않았어요.',
  declineKeep:
    '이 화면을 닫으면 돼요. 새로 로그인할 수는 없지만, 계정과 이미 연결된 앱은 자동으로 지워지거나 끊기지 않아요.',
} as const;
