// 가입 화면이 보낼 처리방침과 이용약관 버전을 화면을 연 순간 한 번 정해 고정한다(RPL-673).
// 화면을 연 뒤 시행일이 와도 값을 바꾸지 않는다. 서버 버전과 달라지면 서버가 409로 막고, 화면은 새로고침 안내를 보인다.
import { useState } from 'react';

import { appliedPrivacyVersion } from '@/constants/privacy-policy';
import { appliedTermsVersion } from '@/constants/terms-version';

export function usePrivacyVersionAtOpen(): string {
  const [version] = useState(() => appliedPrivacyVersion());
  return version;
}

export function useTermsVersionAtOpen(): string {
  const [version] = useState(() => appliedTermsVersion());
  return version;
}
