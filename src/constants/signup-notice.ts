// 가입 화면 안내와 필수 확인란 문구의 단일 원본(RPL-626). 확인 값은 화면에서만 쓰고 서버로 보내지 않는다.
// 링크가 들어가는 문장은 앞·링크·뒤로 나눠 둔다.
export const SIGNUP_NOTICE = {
  title: '가입 전에 확인해 주세요',
  items: [
    { label: '받는 정보:', text: '아이디, 이메일, 비밀번호, 접속 기록(IP, 브라우저 정보)' },
    { label: '쓰는 곳:', text: '가입, 이메일 인증, 로그인, 서비스 보호. 광고에는 쓰지 않아요.' },
    {
      label: '보관:',
      text: '가입 정보는 삭제를 요청할 때까지, 접속 기록은 최대 30일 보관해요. 인증을 마치지 않아도 가입 정보는 자동으로 지워지지 않아요.',
    },
    { label: '삭제 요청:', text: 'support@ranikunlabs.com' },
  ],
  privacyLink: '개인정보 처리방침 자세히 보기',
} as const;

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
