import { BETA_PUBLIC_API_ENABLED, LOGIN_ENABLED } from '@/constants/beta-api';
import { CONNECTION_STATE_FIRST_LINE } from '@/constants/devai-auth-copy';
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { MCP_CONNECTION_INFO } from '@/lib/beta-api/connection-info';
import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';

// 무료 Beta 임시 홈페이지의 준비 상태 원본. 실제 API(신청·로그인·연결 상태)가 생기면 이 파일의 값만 교체한다.
// 지금은 API가 없으므로 모든 값은 "준비 중"·"안내"다. 가짜 성공 상태를 만들지 않는다.

export type FeatureAvailability = 'preparing' | 'available';

// 무료 Beta 신청 API가 아직 없다(RPL-464). 신청 폼을 가짜로 제출하지 않는다.
export const BETA_APPLICATION_AVAILABILITY: FeatureAvailability = BETA_PUBLIC_API_ENABLED
  ? 'available'
  : 'preparing';

// V0.1 원격 기능 3개(V01_FEATURES)의 준비 상태. 홈(home-copy.ts), 가이드(V01_FEATURE_COPY), 가입(SIGNUP_LEAD), 연결 화면의 문구가 이 값 하나로 함께 바뀐다.
// 서버 주소가 있고 가입도 연 빌드에서만 'available'이다. 주소만 넣은 빌드는 준비 중으로 안내한다.
// 'available'은 실제 Claude 웹 연결 시험을 통과했다는 뜻이다. 그래서 가입을 연 빌드는 시험을 통과한 뒤에만 승격한다(docs/deploy/cloudflare.md 4장).
export const V01_FEATURE_AVAILABILITY: FeatureAvailability =
  MCP_CONNECTION_INFO !== null && SIGNUP_OPEN ? 'available' : 'preparing';

// 가이드에서 기능 상태를 말하는 문장. available 문장은 대체안이며 Owner 승인 전이다.
export const V01_FEATURE_COPY: Record<
  FeatureAvailability,
  { badge: string; developerNote: string; listNote: string; troubleshooting: string }
> = {
  preparing: {
    badge: 'V0.1 출시 예정',
    developerNote: '세 기능은 V0.1 출시 예정이에요. 지금은 연결 방법을 미리 볼 수 있어요.',
    listNote: '아래 기능은 아직 쓸 수 없어요. 예시는 출시 후 쓸 수 있는 요청 문장이에요.',
    troubleshooting: '세 기능은 V0.1 출시 예정이라 아직 쓸 수 없어요.',
  },
  available: {
    badge: '사용 가능',
    developerNote: '세 기능은 Claude 웹에 연결하면 쓸 수 있어요.',
    listNote: 'Claude 웹에 연결한 뒤 아래 예시처럼 요청해 보세요.',
    troubleshooting: 'AI 설정에서 Dev AI 연결이 켜져 있는지 확인하고, 잠시 뒤 다시 요청해 주세요.',
  },
};

// 실제 배포 묶음이 제공하는 도구 3개(2026-12-22 확인). 가이드가 이 목록을 쓴다. 내부 도구명은 화면에 쓰지 않는다.
// example은 서버의 절차 연결 규칙에서 실제로 절차가 나오거나 검사가 되는 문장만 둔다.
export const V01_FEATURES = [
  {
    title: '작업 경로',
    body: '요청에 맞는 절차를 찾아 안내해요.',
    example: '시니어 관점으로 검토해 줘.',
  },
  {
    title: '절차',
    body: '결과 보고, 한국어 글쓰기, 개발 진행, 시작 전 위험 점검의 진행 순서와 확인 항목, 실행 환경 지원표를 안내해요. 목표 이어가기는 직접 요청할 때만 안내해요.',
    example: '개발 결과 보고 절차를 알려 줘.',
  },
  {
    title: '검수 확인',
    body: 'Dev AI의 개발 결과 보고 형식을 갖췄는지, 한국어로 쓴 보고인지를 참고용으로 확인해요. 다른 보고서 형식이나 내용이 맞는지는 판단하지 않아요.',
    example: '이 개발 결과 보고가 Dev AI의 보고 형식을 갖췄는지 확인해 줘.',
  },
] as const;

// 연결할 수 있는 AI 범위 안내. 홈·가이드·연결 화면이 같은 문장을 쓴다.
export const CLIENT_SCOPE_TEXT =
  '지금은 Claude 웹 연결만 안내해요. Claude Code·Codex·ChatGPT는 준비 중이에요.';

// 로그인은 VITE_LOGIN_ENABLED='true'이고 LOGIN_URL이 승인 호스트 핀을 통과할 때만 열린다(RPL-519). 빌드 env가 비면 'preparing'.
export const LOGIN_AVAILABILITY: FeatureAvailability = LOGIN_ENABLED ? 'available' : 'preparing';

// 가용성 표의 가입·로그인 상태. 상단 메뉴의 로그인 링크와 같은 조건(Dev AI 인증 스위치 + 승인 Origin)도 함께 본다.
const ACCOUNT_AVAILABILITY: FeatureAvailability =
  LOGIN_ENABLED ||
  (DEVAI_AUTH_ENABLED &&
    parseApprovedApiOrigin(import.meta.env.VITE_BETA_API_ORIGIN ?? null) !== null)
    ? 'available'
    : 'preparing';

// 초대 확인·수락 API와 OAuth 로그인은 현재 503을 돌려준다(연동 전).
export const OAUTH_AVAILABILITY: FeatureAvailability = 'preparing';

export type ClientSupportStatus = 'available' | 'documented' | 'preparing';

export interface ClientSupportRow {
  client: string;
  status: ClientSupportStatus;
}

// 서버에 등록된 클라이언트는 Claude 웹 커스텀 커넥터뿐이다. 나머지는 시험하지 않았으므로 준비 중으로 둔다.
export const CLIENT_SUPPORT_ROWS: readonly ClientSupportRow[] = [
  {
    client: 'Claude 웹',
    status: V01_FEATURE_AVAILABILITY === 'available' ? 'available' : 'documented',
  },
  { client: 'Claude Code', status: 'preparing' },
  { client: 'Codex', status: 'preparing' },
  { client: 'ChatGPT 웹', status: 'preparing' },
];

export const CLIENT_SUPPORT_LABEL: Record<ClientSupportStatus, string> = {
  available: '사용 가능',
  documented: '문서상 가능 · 미검증',
  preparing: '준비 중',
};

// Dev AI 가용성 표. 실제 상태 API가 없으므로 값은 현재 확인된 사실만 적는다.
export interface DevAiAvailabilityRow {
  item: string;
  status: FeatureAvailability | 'unconfirmed';
  note: string;
}

// 로그인만 열린 빌드에서는 '가입·로그인'을 한 줄로 '사용 가능'이라 하면 틀리므로 나눠 적는다.
const ACCOUNT_ROWS: readonly DevAiAvailabilityRow[] =
  ACCOUNT_AVAILABILITY === 'available' && !SIGNUP_OPEN
    ? [
        {
          item: '로그인',
          status: 'available',
          note: '이미 만든 계정으로 로그인할 수 있어요. 연결하려면 이메일 인증을 마쳐야 해요.',
        },
        { item: '가입', status: 'preparing', note: '지금은 새 계정을 만들 수 없어요.' },
      ]
    : [
        {
          item: '가입·로그인',
          status: ACCOUNT_AVAILABILITY,
          note:
            ACCOUNT_AVAILABILITY === 'available'
              ? '가입과 로그인을 할 수 있어요. 연결하려면 이메일 인증을 마쳐야 해요.'
              : '로그인 연결이 아직 준비되지 않았어요.',
        },
      ];

export const DEV_AI_AVAILABILITY_ROWS: readonly DevAiAvailabilityRow[] = [
  // 가입에는 신청이 필요 없다. 신청을 받는 동안에만 줄을 보인다.
  ...(BETA_APPLICATION_AVAILABILITY === 'available'
    ? [
        {
          item: '무료 베타 신청',
          status: BETA_APPLICATION_AVAILABILITY,
          note: '지금 신청을 받고 있어요.',
        },
      ]
    : []),
  ...ACCOUNT_ROWS,
  V01_FEATURE_AVAILABILITY === 'available'
    ? {
        item: 'Claude 연결',
        status: 'available',
        note: 'Claude 웹에 연결해 쓸 수 있어요.',
      }
    : {
        item: 'Claude 연결',
        status: 'unconfirmed',
        note: 'Claude에서 실제로 연결되는지 아직 확인하지 않았어요.',
      },
];

// 연결 상태 설명. 실제 연결 상태를 보여주는 것이 아니라 "이런 단계가 있다"는 안내다.
export const CONNECTION_STATE_GUIDE: readonly string[] = [
  CONNECTION_STATE_FIRST_LINE,

  '일시 오류: 서버가 응답하지 못해 잠시 뒤 다시 시도해야 하는 상태',
  '등록됨: 클라이언트에 주소가 등록됐지만 아직 호출이 확인되지 않은 상태',
  '첫 호출 확인됨: 실제로 도구가 호출되어 연결이 끝난 상태',
  '실패·만료: 연결이 끊겨 다시 연결해야 하는 상태',
];

// 랜딩의 기능 소개 카드(F1~F6)와 제공 구분.
// 문구 원천은 Confluence 전략 기록이다. 아래 매핑은 Owner 확정 전 임시값이며, 결정은 Owner가 한다.
// 근거는 내부 Local Harness 스킬 문서다. 근거가 없는 기능은 "향후 예정"으로 둔다.
export type FeatureSupport = 'local' | 'beta_planned' | 'partial' | 'future';

export const FEATURE_SUPPORT_LABEL: Record<FeatureSupport, string> = {
  local: '공개 Local Harness에서 지원',
  beta_planned: 'Beta(V0.1)에서 제공 예정',
  partial: '일부 지원',
  future: '향후 예정',
};

export interface FeaturePreviewCard {
  id: 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6';
  title: string;
  example: string;
  support: readonly FeatureSupport[];
}

export const FEATURE_PREVIEW_CARDS: readonly FeaturePreviewCard[] = [
  {
    // 근거: engineering-communication-ko (결과를 한국어로 정리해 보고)
    id: 'F1',
    title: '한국어 커뮤니케이션 품질',
    example: '결과 쉽게 정리해 줘',
    support: ['local'],
  },
  {
    // 근거: project-context (설계·결정 맥락 저장·재개) + Jira-first 점검(기존 이슈 확인 advisory)
    // Remote MCP(V0.1)는 문서 검색을 제공하지 않으므로 'beta_planned'를 붙이지 않는다.
    id: 'F2',
    title: 'AI 업무 파악',
    example: '기존 이슈와 설계 찾아 줘',
    support: ['local'],
  },
  {
    // 근거: dev-main-flow (승인된 개발 작업의 구현·테스트·검수 절차)
    id: 'F3',
    title: 'AI 작업 실행·검수',
    example: '이 업무 처리하고 검수해 줘',
    support: ['local'],
  },
  {
    // 근거: adaptive-goal-closure (명시 호출로 승인된 목표를 이어서 진행)
    id: 'F4',
    title: '목표까지 연속 진행',
    example: '목표까지 이어서 진행해 줘',
    support: ['local'],
  },
  {
    // 근거: AI별 adapter(Claude Code·Codex 설치 안내). ChatGPT 웹은 지원 안 함이므로 "일부 지원".
    id: 'F5',
    title: '여러 AI 환경 연동',
    example: '여러 AI 환경에서 사용해 줘',
    support: ['partial'],
  },
  {
    // 근거 없음: 전체 업무 상황과 다음 결정을 한 번에 브리핑하는 스킬이 없다(batch-report는 하위 결과 종합용).
    id: 'F6',
    title: '통합 업무 브리핑',
    example: '전체 업무 상황과 다음 결정 알려 줘',
    support: ['future'],
  },
];
