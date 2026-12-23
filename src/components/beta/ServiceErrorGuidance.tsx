import { PRIVACY_NOTICE } from '@/constants/public-notice';

export type ServiceErrorKind = 'unavailable' | 'unauthorized';

interface GuidanceCopy {
  title: string;
  steps: readonly string[];
}

// 서버 오류 대응 안내. 실제 재시도·재연결 동작은 아직 없고, 사용자가 따라야 할 행동만 적는다.
const GUIDANCE: Record<ServiceErrorKind, GuidanceCopy> = {
  unavailable: {
    title: '서버가 잠시 응답하지 않아요',
    steps: [
      '잠시 뒤 다시 시도해 주세요.',
      '같은 요청을 짧은 간격으로 연속 재시도하지 않아요.',
      `여러 번 다시 시도해도 같으면 ${PRIVACY_NOTICE.generalContactChannel}으로 문의해 주세요.`,
    ],
  },
  unauthorized: {
    title: '다시 연결이 필요해요',
    steps: [
      'Claude의 커넥터 설정에서 Dev AI의 연결(Connect)을 다시 누르고 로그인해 주세요.',
      '그래도 안 되면 Dev AI를 제거한 뒤 다시 등록해 주세요.',
      '만료된 로그인 정보로 같은 요청을 반복하지 않아요.',
    ],
  },
};

export function ServiceErrorGuidance({ kind }: { kind: ServiceErrorKind }) {
  const copy = GUIDANCE[kind];
  return (
    <section className="beta-alert beta-alert-warn" aria-label={copy.title}>
      <p>
        <strong>{copy.title}</strong>
      </p>
      <ul className="beta-list">
        {copy.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
    </section>
  );
}
