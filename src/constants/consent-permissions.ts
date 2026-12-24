// 연결 허용 화면이 권한을 쉬운 말로 푸는 표. 서버가 실제로 제공하는 도구와 같아야 한다.
// 표에 없는 권한은 숨기거나 짐작하지 않고 이름 그대로 보인다.
const PERMISSION_MEANINGS: ReadonlyMap<string, readonly string[]> = new Map([
  ['mcp:read', ['답변 절차와 점검표 가져오기', '요청에 맞는 절차 찾기', '보고서 형식 검사하기']],
  ['documents:read', ['내 문서 허브의 문서와 카테고리를 찾고 읽고, 사용량을 봅니다']],
  [
    'documents:create',
    ['내 문서 허브에 새 문서와 새 카테고리를 만듭니다. 고치거나 지울 수는 없습니다'],
  ],
]);

export const permissionMeaning = (permission: string): readonly string[] | null =>
  PERMISSION_MEANINGS.get(permission) ?? null;

// 서버가 준 이름이 정확히 Claude일 때만 짧게 부른다. 비슷한 이름은 받은 그대로 보여 사칭을 알아볼 수 있게 한다.
const CLAUDE_APP_NAMES: readonly string[] = ['Claude', 'Claude (claude.ai)'];

export const shortAppName = (appName: string): string =>
  CLAUDE_APP_NAMES.includes(appName) ? 'Claude' : appName;

// 표시 타일은 좁아 긴 이름이 잘린다. 잘린 이름이 Claude처럼 보이지 않게, 확인된 Claude가 아니면 이름을 넣지 않는다.
export const markAppName = (appName: string): string =>
  shortAppName(appName) === 'Claude' ? 'Claude' : 'AI 앱';
