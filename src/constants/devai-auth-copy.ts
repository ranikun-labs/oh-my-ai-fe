// Dev AI 인증 연결(DEVAI_AUTH_ENABLED=true) 경로의 화면 문구 초안. RPL-446.
// 기존 신청·초대 모델의 문구(승인·초대 결정)가 이메일 인증 가입 모델과 어긋나는 곳의 대체 문구다.
// 기본(꺼짐) 경로의 문구와 동의 문구(CONSENT_TEXT)·개인정보 처리방침 본문은 바꾸지 않는다.
// 아래 항목 중 화면에 연결된 것은 CONNECTION_STATE_GUIDE의 첫 줄과 로그인 실패 안내(LOGIN_FAILED_*)뿐이다. 나머지는 연결 PR에서 정할 때까지 대체안으로만 둔다.

import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth';

// 이전 검수 지적 F3: availability.ts의 '승인됨'은 운영자 승인 모델 문구다. 인증 경로에서는 가입 완료로 쓴다.
export const CONNECTION_STATE_FIRST_LINE_AUTH = '가입 완료: 이메일 인증을 마치고 가입이 끝난 상태';
export const CONNECTION_STATE_FIRST_LINE_APPLY = '승인됨: 베타 신청이 승인된 상태';
export const CONNECTION_STATE_FIRST_LINE = DEVAI_AUTH_ENABLED
  ? CONNECTION_STATE_FIRST_LINE_AUTH
  : CONNECTION_STATE_FIRST_LINE_APPLY;

// 비밀번호 로그인 실패 안내. 로그인 화면과 연결 해제 화면의 재로그인이 함께 쓴다(RPL-627).
export const LOGIN_FAILED_NOTICE =
  '아이디·비밀번호가 맞지 않거나 이메일 인증이 완료되지 않았습니다.';
// 로그인 실패 안내 옆의 이메일 인증 화면 링크. 모든 로그인 실패에 똑같이 보인다.
export const LOGIN_FAILED_VERIFY_LINK = '이메일 인증을 아직 마치지 않았나요?';

// 이메일 인증 일반 안내(화면은 아직 없다). 서버는 제한 여부를 응답으로 알려 주지 않으므로 일반 안내만 둔다.
export const EMAIL_VERIFICATION_LIMIT_NOTICE = '여러 번 틀리면 잠시 제한될 수 있어요(최대 15분).';

// 가입 후 안내. 신규·중복 여부와 상관없이 같은 문구를 쓴다(계정 존재를 암시하지 않는다).
export const SIGNUP_SENT_NOTICE =
  '입력한 이메일로 안내가 발송될 수 있어요. 메일함을 확인해 주세요.';

// 미연결 대체안(남은 항목). 지적 번호는 이전 검수 기준이다.
export const DEVAI_AUTH_COPY_PENDING = {
  // F1: BetaResultPage·applyResult.ts의 '초대가 결정되면 ...' 문구는 초대 결정 모델이다. 이메일 인증 메일 안내로 바꾼다.
  f1_resultMailNotice:
    '가입하면 먼저 AWS(Amazon SES)에서 영문 이메일 인증 메일이 와요. 메일 속 안내에 따라 인증해 주세요.',
  // F2: public-notice.ts의 '신청 검토와 초대 안내에 사용'은 가입 모델에서 목적이 다르다.
  f2_collectedUsage: '이메일 인증 메일 발송과 가입·로그인 처리에 사용',
  // F4: approval_pending(운영자 승인 대기)이 '자격 확인 중'으로 보이는 의미 불일치. 인증 경로에서는 자격(devAiAccess) 확인 중으로만 쓴다.
  f4_eligibilityPending: '이용 자격을 확인하고 있어요. 잠시 뒤 다시 시도해 주세요.',
} as const;
