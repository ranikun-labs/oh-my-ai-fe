import { SERVER_LOG_RETENTION } from './legal-periods';

// 가입 화면 안내와 필수 확인란 문구의 단일 원본(RPL-626). 확인 값은 가입 요청에 함께 보내고 서버가 기록한다.
// 링크가 들어가는 문장은 앞·링크·뒤로 나눠 둔다.
export const SIGNUP_NOTICE = {
  title: '가입 전에 확인해 주세요',
  items: [
    {
      label: '받는 정보:',
      text: '아이디, 이메일, 비밀번호, 만 14세 확인과 약관 동의 기록, 접속 기록(IP, 브라우저 정보)',
    },
    { label: '쓰는 곳:', text: '가입, 이메일 인증, 로그인, 서비스 보호. 광고에는 쓰지 않아요.' },
    {
      label: '보관:',
      text: `가입 정보는 삭제를 요청할 때까지, 접속 기록은 최대 ${SERVER_LOG_RETENTION} 보관해요. 인증을 마치지 않아도 가입 정보는 자동으로 지워지지 않아요.`,
    },
    { label: '삭제 요청:', text: 'support@ranikunlabs.com' },
  ],
  privacyLink: '개인정보 처리방침 자세히 보기',
} as const;

// 이메일로만 가입하는 화면(RPL-673)의 안내. 아이디를 받지 않는다. 서버가 아이디를 만들어 저장하는 사실은 처리방침에 적는다.
// 스위치가 꺼진 빌드는 이 값을 쓰지 않는다(EmailOnlySignupPage는 이메일 가입 화면이 열릴 때만 그린다).
export const EMAIL_ONLY_SIGNUP_NOTICE_ITEMS = [
  {
    label: '받는 정보:',
    text: '이메일, 비밀번호, 만 14세 확인과 약관 동의 기록, 접속 기록(IP, 브라우저 정보)',
  },
  SIGNUP_NOTICE.items[1],
  SIGNUP_NOTICE.items[2],
  SIGNUP_NOTICE.items[3],
] as const;

// Google로 가입하거나 다시 동의할 때의 안내. 비밀번호를 받지 않고 이메일 인증도 없다.
export const GOOGLE_SIGNUP_NOTICE_ITEMS = [
  {
    label: '받는 정보:',
    text: 'Google 계정의 이메일과 계정 식별값, 만 14세 확인과 약관 동의 기록, 접속 기록(IP, 브라우저 정보)',
  },
  { label: '쓰는 곳:', text: '가입, 로그인, 서비스 보호. 광고에는 쓰지 않아요.' },
  {
    label: '보관:',
    text: `가입 정보는 삭제를 요청할 때까지, 접속 기록은 최대 ${SERVER_LOG_RETENTION} 보관해요.`,
  },
  SIGNUP_NOTICE.items[3],
] as const;

export const SIGNUP_CONFIRMATIONS = {
  age: { label: '(필수) 만 14세 이상이에요.', error: '만 14세 이상인지 확인해 주세요.' },
  terms: {
    before: '(필수) ',
    link: '이용약관',
    after: '을 읽었고 동의해요.',
    error: '이용약관을 확인하고 동의해 주세요.',
  },
} as const;

export const SIGNUP_LINK_HINT = '새 탭에서 열려요.';

// 가입 화면 소개 한 줄. Claude 연결 시험을 통과하기 전에는 지금 연결된다고 말하지 않는다(availability.ts V01_FEATURE_AVAILABILITY).
export const SIGNUP_LEAD: Record<'preparing' | 'available', string> = {
  preparing: '계정을 만들어 두면 Claude 연결이 열릴 때 바로 시작할 수 있어요.',
  available: '계정을 만들면 Claude에 Dev AI를 연결할 수 있어요.',
};
