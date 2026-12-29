# 라우트 목록 (nav-map)

라우트 정의의 유일한 소스는 `src/constants/routes.ts`이며, 이 문서는 그 목록의 기준 설명이다.
라우터 등록은 `src/app/AppRouter.tsx`에서 한다. 공개 웹 주소를 컴포넌트에 하드코딩하지 않는다.

| 경로 | 상수 | 화면 | 프리렌더 | 비고 |
| --- | --- | --- | --- | --- |
| `/` | `BETA_ROUTE_PATHS.landing` | Dev AI 랜딩 | 예 | 제품 소개, 가입·로그인·가이드 진입. 가입을 쓸 수 없으면 준비 중 표시 |
| `/guide` | `BETA_ROUTE_PATHS.guide` | 사용 가이드 | 예 | 정적 콘텐츠, 토큰·개인정보 없음 |
| `/connect` | `BETA_ROUTE_PATHS.connect` | Claude 연결 안내 | 예 | 연결 정보, 기능별 열림 상태, 연결 해제 방법. 주소가 빌드에 없으면 준비 중 표시 |
| `/beta` | `BETA_ROUTE_PATHS.beta` | 옛 베타 신청 주소 | 아니오 | 접수 플래그가 꺼져 있으면(기본) `/beta/signup`으로 redirect. 메뉴·홈 버튼에서 연결하지 않음(SPA 전용) |
| `/login` | `BETA_ROUTE_PATHS.login` | 가입·로그인 입구 | 예 | 주소 미정이면 준비 중. 로그인 실패 안내는 한 문구이고, 옆에 이메일 인증 화면 링크를 둠. Claude 연결 요청으로 들어오면 그 요청의 `interactionUid`를 로그인 요청에 함께 보냄. 비밀번호 재설정 스위치가 켜지면 재설정 링크가 보임 |
| `/password-reset` | `BETA_ROUTE_PATHS.passwordReset` | 비밀번호 재설정 | 아니오 | 이메일 입력, 코드와 새 비밀번호, 완료를 한 주소에서 진행함. 입력값은 화면 메모리에만 있어 새로고침하면 처음부터 시작함. 스위치(`VITE_DEVAI_PASSWORD_RESET_ENABLED`)가 꺼진 빌드는 입력칸 없이 준비 중만 안내함(SPA 전용) |
| `/login/google/complete` | `BETA_ROUTE_PATHS.googleLoginComplete` | Google 로그인 완료 복귀 | 아니오 | 서버가 302로 보냄. Google 스위치(`VITE_DEVAI_GOOGLE_LOGIN_ENABLED`)가 꺼져 있으면 복구 요청 없이 준비 중 안내. 연결을 끊으려고 새로 로그인한 경우에는 계정을 보여 주고 해제를 이어 감(SPA 전용) |
| `/login/google/confirm` | `BETA_ROUTE_PATHS.googleSignupConfirm` | Google 가입 확인·약관 재동의 | 아니오 | 서버가 `result` 하나만 붙여 302로 보냄. 가린 이메일을 보이고 확인란을 직접 켜야 보냄. 확정 직전에 계정을 다시 조회해 달라졌으면 멈춤. 'AI 연결 끊기'는 `VITE_DEVAI_DISCONNECT_ENABLED`를 켠 빌드에만 있음. Google 스위치가 꺼져 있으면 요청 없이 준비 중 안내(SPA 전용) |
| `/beta/signup` | `BETA_ROUTE_PATHS.signup` | 이메일 가입(공개 웹 가입, DEC-176) | 아니오 | 가입이 열린 빌드는 이메일로만 가입하는 `EmailOnlySignupForm`을 렌더링(따로 켜는 변수 없음). 가입 스위치(`VITE_DEVAI_SIGNUP_OPEN`)가 꺼진 빌드는 `EmailSignupPage`가 입력칸 없이 준비 중만 안내함. Google 화면 스위치와 버튼 스위치(`VITE_DEVAI_GOOGLE_BUTTON_ENABLED`)가 모두 켜져 있으면 "Google로 계속하기" 버튼도 보임(확인란과 묶지 않음. 신규 가입 확인은 서버가 강제해야 하며, 그 전에는 Google을 켠 운영 빌드가 실패함). 제출 경로 미정(null)이면 제출 안 함. 만 14세 이상·이용약관 확인란 2개를 모두 체크해야 제출하고, 확인 값과 약관 버전(`src/constants/terms-version.ts`)을 가입 요청에 함께 보냄. 초대 티켓(beta_signup_ticket)은 읽지 않음(SPA 전용). 초대 가입 화면 `SignupPage.tsx`는 라우트에 없음(사용처는 테스트뿐) |
| `/beta/signup/code` | `BETA_ROUTE_PATHS.signupCode` | 이메일 가입 인증번호 입력(RPL-673) | 아니오 | `EmailOnlySignupCodePage`. 가입이 닫힌 빌드는 `/beta/signup`으로 redirect. 가입 표식은 탭 sessionStorage에만 두고 주소에 넣지 않음 |
| `/privacy` | `BETA_ROUTE_PATHS.privacy` | 개인정보 처리방침 | 아니오 | 문구는 `src/constants/privacy-policy.ts`, 운영자가 채우는 값은 `src/constants/legal-owner-fields.ts`(SPA 전용) |
| `/terms` | `BETA_ROUTE_PATHS.terms` | 이용약관 | 아니오 | 문구는 `src/constants/terms.ts`. 바닥글과 가입 화면에서 연결(SPA 전용) |
| `/beta/verify-email` | `BETA_ROUTE_PATHS.emailVerification` | 이메일 인증 코드 입력 | 아니오 | loginId를 라우터 state로만 받음(가입 직후에는 그대로 쓰고, 로그인 실패·연결 해제 재로그인에서 오면 입력 칸에 미리 채움. 없으면 직접 입력). 재발송은 대기 60초, 제출 경로 미정이면 제출 안 함(SPA 전용) |
| `/beta/result` | `BETA_ROUTE_PATHS.betaResult` | 신청 결과 | 아니오 | 처리 결과 화면(SPA 전용) |
| `/invite` | `BETA_ROUTE_PATHS.inviteHome` | 초대 링크 확인 | 아니오 | 초대 토큰 화면(SPA 전용) |
| `/oauth/consent` | `BETA_ROUTE_PATHS.oauthConsent` | OAuth 동의 | 아니오 | 검증된 요청 정보가 없으면 허용 비활성. 서버가 최근 로그인을 요구하면 다시 로그인을 한 번만 권하고, 그래도 안 되면 Claude에서 새로 시작하게 함. Google로 로그인한 경우에는 이메일 코드 확인 단계를 먼저 보이고, 확인한 뒤 허용을 따로 물음(SPA 전용) |
| `/documents` | `DOCUMENT_HUB_PATHS.home` | 문서 허브(목록·카테고리) | 아니오 | 스위치(`VITE_DEVAI_DOCUMENT_HUB_ENABLED`)가 정확히 `true`인 빌드에만 주소가 있고, 메뉴는 그 빌드에서 로그인한 동안에만 보임. 로그인하지 않고 주소로 오면 로그인을 안내함. 아직 공개 전이라 개발 서버와 화면 시험용 빌드에서만 열리고, 운영 빌드에서 켜면 빌드가 실패함. 하위 주소는 `/documents/new`(작성), `/documents/:documentId`(읽기), `/documents/:documentId/edit`(수정). 하위 주소는 모두 목록을 감싼 한 화면(`HubLayout`) 안에서 바뀌며, 900px 미만은 한 칸, 900px부터 두 칸, 1200px부터 세 칸이다. `?category`는 화면을 오가도 이어진다. 찾기 말은 주소에 두지 않고 이 탭의 메모리에만 두어 새로고침하면 사라진다. 옛 `?q=` 주소는 값을 쓰지 않고 주소에서 지운다 (SPA 전용) |
| `/status` | `BETA_LEGACY_ROUTE_PATHS.status` | 예전 주소 | 아니오 | `/connect#availability`로 redirect |
| `/oauth/disconnect` | `BETA_LEGACY_ROUTE_PATHS.oauthDisconnect` | 연결 해제 복귀 화면 | 아니오 | redirect가 아니라 `DisconnectReturnPage`를 SPA로 렌더링. 이메일 이용자는 다시 로그인하고, Google 이용자는 가린 이메일을 확인한 뒤 진행함(해제·Google 스위치를 모두 켠 빌드) |

프리렌더 대상 목록의 정본은 `src/prerender/manifest.ts`이며, `scripts/verify-prerender-output.mjs`의 `APPROVED_PAGES`와 같은 목록이어야 한다.
