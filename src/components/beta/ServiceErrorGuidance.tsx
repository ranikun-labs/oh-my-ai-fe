import { MCP_COLD_START_MINUTES } from '@/constants/availability';

export type ServiceErrorKind = 'unavailable' | 'unauthorized';

interface GuidanceCopy {
  title: string;
  steps: readonly string[];
}

// 서버 오류 대응 안내. 실제 재시도·재연결 동작은 아직 없고, 사용자가 따라야 할 행동만 적는다.
const GUIDANCE: Record<ServiceErrorKind, GuidanceCopy> = {
  unavailable: {
    title: '503 · 서비스 준비 중',
    steps: [
      `서버가 깨어나는 데 약 ${MCP_COLD_START_MINUTES}분 걸릴 수 있어요. 잠시 기다린 뒤 한 번씩 다시 시도해 주세요.`,
      '같은 요청을 짧은 간격으로 연속 재시도하지 않아요.',
      '여러 번 다시 시도해도 같으면 베타 운영 안내를 기다려 주세요.',
    ],
  },
  unauthorized: {
    title: '401 · 연결이 끊기거나 로그인이 만료됨',
    steps: [
      '클라이언트에서 Remote MCP 연결을 다시 등록해 주세요(재연결).',
      '로그인이 필요하면 로그인 연결이 열린 뒤 다시 로그인해 주세요.',
      '만료된 토큰으로 반복 요청하지 않아요.',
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
