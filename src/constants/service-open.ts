import { resolveServiceOpen } from './service-open-rule';

// 이 빌드에서 기본 기능을 제공하는지 여부(RPL-673). 가입, 비밀번호 재설정, Google, 연결 해제가 이 값 하나를 함께 쓴다.
// Google로 가입한 사람이 스스로 연결을 끊을 화면이 항상 함께 있어야 하므로 둘을 따로 켜고 끄는 값을 두지 않는다.
export const SERVICE_OPEN: boolean = resolveServiceOpen(
  import.meta.env.VITE_BETA_API_ORIGIN ?? null,
);
