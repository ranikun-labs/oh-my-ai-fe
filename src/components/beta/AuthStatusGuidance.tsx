import { PRIVACY_NOTICE } from '@/constants/public-notice';

// 인증 흐름의 안내 상태. 각 상태마다 사용자가 할 다음 행동을 하나만 적는다.
// DEV_AI_NOT_GRANTED는 서버 자격 응답 코드 이름이다. 화면에는 코드 대신 안내 문장만 보여 준다.
export type AuthStatusKind =
  'error' | 'session_expired' | 'link_expired' | 'DEV_AI_NOT_GRANTED' | 'approval_pending';

const CONTACT = PRIVACY_NOTICE.generalContactChannel ?? '문의 채널';

const COPY: Record<
  AuthStatusKind,
  { title: string; state: string; next: string; tone: 'warn' | 'danger' }
> = {
  error: {
    title: '요청을 처리하지 못했어요',
    state: '연결 오류',
    next: '잠시 뒤 다시 시도해 주세요.',
    tone: 'danger',
  },
  session_expired: {
    title: '로그인 시간이 지났어요',
    state: '세션 만료',
    next: '다시 로그인해 주세요.',
    tone: 'warn',
  },
  link_expired: {
    title: '초대 링크를 더 이상 쓸 수 없어요',
    state: '링크 만료',
    next: `${CONTACT}로 새 초대를 요청해 주세요.`,
    tone: 'danger',
  },
  DEV_AI_NOT_GRANTED: {
    // 서버는 이메일 미인증과 승인 전을 구분해 주지 않는다. 어느 쪽인지 단정하지 않는다.
    title: '아직 이용할 수 없어요',
    state: '이메일 인증 전이거나 운영자 승인 대기',
    next: `이메일 인증을 마쳤다면 운영자 승인을 기다린 뒤 다시 시도해 주세요. 궁금한 점은 ${CONTACT}로 문의해 주세요.`,
    tone: 'warn',
  },
  approval_pending: {
    title: '자격을 확인하고 있어요',
    state: '자격 확인 대기',
    next: '잠시 뒤 다시 시도해 주세요.',
    tone: 'warn',
  },
};

export function AuthStatusGuidance({ kind }: { kind: AuthStatusKind }) {
  const copy = COPY[kind];
  return (
    <section
      className={
        copy.tone === 'danger' ? 'beta-alert beta-alert-danger' : 'beta-alert beta-alert-warn'
      }
      role="status"
      aria-label={copy.title}
    >
      <p>
        <strong>{copy.title}</strong>
      </p>
      <p>현재 상태: {copy.state}</p>
      <p>다음 행동: {copy.next}</p>
    </section>
  );
}
