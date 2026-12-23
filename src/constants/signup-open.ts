import { resolveSignupOpen } from './signup-open-rule';

// 이 빌드에서 새 가입을 받는지 여부. 로그인과 Claude 연결은 이 값과 관계없이 동작한다.
export const SIGNUP_OPEN: boolean = resolveSignupOpen(
  import.meta.env.VITE_DEVAI_SIGNUP_OPEN,
  import.meta.env.VITE_BETA_API_ORIGIN ?? null,
);
