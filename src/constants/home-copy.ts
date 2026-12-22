// 홈(`/`)에서 실제 상태에 따라 달라지는 문구의 단일 원본(RPL-519). 상태와 무관한 문구는 화면 파일에 둔다.
// 실제 Claude 웹 연결 시험을 통과하면 availability.ts의 V01_FEATURE_AVAILABILITY 한 값만 'available'로 바꾼다.
// 연결 확인 전 문구는 대체안이며 Owner 승인 전이다.
import type { FeatureAvailability } from '@/constants/availability';

export interface HomeConnectionCopy {
  // 배열의 각 항목은 한 줄 안에서 끊기지 않는 묶음이다.
  heroNote: readonly string[];
  momentsTitle: string;
  faqPlainAi: readonly string[];
}

export const HOME_CONNECTION_COPY: Record<FeatureAvailability, HomeConnectionCopy> = {
  preparing: {
    heroNote: ['무료 오픈 베타 준비 중.', 'Claude 웹부터 지원할 예정'],
    momentsTitle: '이럴 때 쓸 수 있게 준비하고 있습니다',
    faqPlainAi: [
      '간단한 일이라면 충분합니다. Dev AI를 연결하면',
      '살필 것을 일일이 적지 않아도 AI가 찾아 쓰도록 준비하고 있습니다.',
    ],
  },
  available: {
    heroNote: ['무료 오픈 베타. Claude 웹에서 사용 가능,', 'ChatGPT는 준비 중'],
    momentsTitle: '이럴 때 써 보세요',
    faqPlainAi: [
      '간단한 일이라면 충분합니다. Dev AI를 연결하면',
      '살필 것을 일일이 적지 않아도 AI가 찾아 씁니다.',
    ],
  },
};

// 가입 방법 한 줄. Google 스위치를 켠 빌드에서만 Google을 말한다.
export const homeSignupMethod = (googleReady: boolean) =>
  googleReady ? '초대 없이, 이메일이나 Google 계정으로' : '초대 없이, 이메일 인증만으로';
