# Cloudflare Workers 배포 (Static Assets, Dev AI FE)

> **배포는 Owner Gate다.** 이 문서와 `wrangler.jsonc`는 배포 설정만 정한다. 이 PR에서 배포, 로그인, 계정 연결은 하지 않았다(NOT_RUN).
> Pages 구성은 쓰지 않는다. 이전 `cloudflare-pages.md`는 이 문서로 대체했다(RPL-519).

## 1. 설정 (`wrangler.jsonc`)

| 항목                        | 값                        | 이유                                                            |
| --------------------------- | ------------------------- | --------------------------------------------------------------- |
| Worker 이름                 | `devai`                   | 배포 대상 이름. 도메인은 Owner가 정한다                         |
| `main`                      | 없음                      | Worker 로직·API 프록시를 두지 않는 정적 자산 배포               |
| `assets.directory`          | `./dist`                  | Vite 빌드와 prerender 결과                                      |
| `assets.not_found_handling` | `single-page-application` | 없는 경로를 `index.html`(200)로 보낸다. SPA fallback            |
| `assets.html_handling`      | `auto-trailing-slash`     | 기본값. prerender된 `dist/<path>/index.html`을 그 경로에서 서빙 |
| `workers_dev`               | `false`                   | workers.dev 주소를 쓰지 않는다                                  |
| `preview_urls`              | `false`                   | Preview URL OFF                                                 |
| `compatibility_date`        | `2026-12-15`              | 배포 전 확인한 날짜로 올린다                                    |

- `account_id`, `routes`, custom domain, secret은 `wrangler.jsonc`에 쓰지 않는다. 인증은 CI secret 또는 로컬 로그인으로 주입한다.

## 2. SPA fallback: `_redirects`를 쓰지 않는 이유

- 공식 문서는 `_redirects` 규칙이 **Worker 응답에는 적용되지 않는다**고 적는다. 또한 redirect 규칙은 "자산 매칭 여부와 관계없이 항상 적용된다"고 적는다.
  따라서 `/* /index.html 200`을 두면 `/assets/*.js` 같은 실제 파일 요청까지 `index.html`로 바뀔 수 있다. 그래서 `public/_redirects`를 두지 않는다.
- SPA fallback은 `assets.not_found_handling: "single-page-application"`으로 처리한다. 공식 문서: https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
- 정적 파일 우선: 요청 경로와 맞는 자산이 있으면 그 파일이 먼저 서빙되고, 없을 때만 fallback이 적용된다. 공식 문서: https://developers.cloudflare.com/workers/static-assets/ (Routing behavior)
- `html_handling`(공식 문서): https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/
- `verify:prerender`는 `dist/_redirects`가 **없어야** 통과한다(정확한 기대값 검사를 유지).

## 3. 보안 헤더: `public/_headers`

- Workers Static Assets도 `_headers`를 자산 응답에 적용한다(Worker 응답에는 적용되지 않는다). 공식 문서: https://developers.cloudflare.com/workers/static-assets/headers/
- 현재 값(`X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`)은 그대로 둔다. CSP는 막지 않고 위반만 확인하는 단계로 `Content-Security-Policy-Report-Only`를 추가했다(RPL-633). 강제 CSP는 아직 없다. 신고 주소(`report-uri`, `report-to`)가 없으므로 공개 웹의 위반은 어디에도 모이지 않는다. 위반 확인은 e2e 시험과 브라우저 개발자 도구로만 한다. 강제로 바꾸기 전에 신고 받는 방법을 따로 정한다. 정책 값과 시험은 `src/constants/csp-report-only.test.ts`와 `e2e/csp-report-only.spec.ts`다.
- 헤더가 실제 응답에 붙는지는 배포 후 응답으로만 확인한다(아래 5장 배포 완료 조건). 이 PR의 로컬 확인은 `wrangler dev --local` 응답 기준이다.
- Worker 코드를 추가하면 Worker 응답에는 `_headers`가 적용되지 않으므로 헤더를 Worker에서 따로 붙이고 다시 확인한다.

## 4. 빌드와 배포 절차

- 빌드: `pnpm build`(client, SSR, prerender, prerender 검증). 출력은 `dist/`.
- 빌드는 네 종류다. 값은 빌드 환경에서 주입하고 번들에 공개되므로 Secret을 넣지 않는다.

| 종류          | 넣는 변수                                                                 | 화면에서 되는 일                                                                                | 빌드 결과                                          |
| ------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 준비 중       | 없음                                                                      | 안내만 본다. 가입·로그인·연결 정보는 준비 중이다                                                | 통과                                               |
| 로그인·연결만 | `VITE_BETA_API_ORIGIN`, `VITE_MCP_SERVER_URL`, `VITE_OAUTH_ISSUER_ORIGIN` | 이미 가입한 사람의 로그인·이메일 인증·Claude 연결. 가입은 준비 중이고 가입 요청을 보내지 않는다 | 통과                                               |
| 가입 공개     | 위 3개 + `VITE_DEVAI_SIGNUP_OPEN=true`                                    | 위 전부 + 새 이메일 가입                                                                        | 처리방침·이용약관에 빈칸이나 임시 값이 있으면 실패 |
| 전체 공개     | 아래 '전체 공개 빌드 변수' 8개                                            | 위 전부 + Google 가입·로그인, 연결 해제, 비밀번호 재설정                                        | 위 조건과 Google 조건을 모두 지켜야 통과           |

자동 배포로 바꾼 뒤에는 `deploy:build`가 8개를 모두 요구한다. 일부 기능만 끄려면 다음 순서를 지킨다.

1. `scripts/deploy-build.mjs`의 `REQUIRED_PUBLIC_VARS`에서 그 변수를 빼고, `scripts/deploy-build.test.mjs`의 개수 시험도 고친 PR을 병합한다.
2. Owner가 Cloudflare 빌드 변수에서 그 변수를 지운다.
3. 다시 빌드해 공개한다.

급할 때는 서버 기능을 끄거나 이전 Version으로 되돌린다.

### 전체 공개 빌드 변수

모두 번들에 공개되는 값이며 비밀값이 아니다. 이름과 값을 그대로 넣는다. `true`는 소문자이고 앞뒤 공백이 없어야 한다.

| 변수                                | 값                                      | 없으면                                                 |
| ----------------------------------- | --------------------------------------- | ------------------------------------------------------ |
| `VITE_BETA_API_ORIGIN`              | `https://api.devai.ranikunlabs.com`     | 가입 스위치와 함께 쓰면 빌드 실패                      |
| `VITE_MCP_SERVER_URL`               | `https://mcp.devai.ranikunlabs.com/mcp` | 빌드는 되지만 연결 화면에서 서버 주소를 복사할 수 없다 |
| `VITE_OAUTH_ISSUER_ORIGIN`          | `https://oauth.devai.ranikunlabs.com`   | 빌드는 되지만 허용한 뒤 Claude로 돌아가지 못한다       |
| `VITE_DEVAI_SIGNUP_OPEN`            | `true`                                  | Google과 함께 쓰면 빌드 실패                           |
| `VITE_DEVAI_DISCONNECT_ENABLED`     | `true`                                  | Google과 함께 쓰면 빌드 실패                           |
| `VITE_DEVAI_PASSWORD_RESET_ENABLED` | `true`                                  | 재설정 화면이 준비 중으로 나온다                       |
| `VITE_DEVAI_GOOGLE_LOGIN_ENABLED`   | `true`                                  | 버튼 스위치와 함께 쓰면 빌드 실패                      |
| `VITE_DEVAI_GOOGLE_BUTTON_ENABLED`  | `true`                                  | Google 화면은 동작하고 버튼만 숨는다                   |

문서 허브 변수 두 개(`VITE_DEVAI_DOCUMENT_HUB_ENABLED`, `VITE_DEVAI_DOCUMENT_HUB_API`)는 공개 전에 넣지 않는다. `deploy:build`는 하나라도 있으면 실패한다. `pnpm build`만 쓰면 `VITE_DEVAI_DOCUMENT_HUB_ENABLED=true`는 실패하고, API 변수만 넣으면 빌드는 통과하지만 허브는 열리지 않는다.

먼저 주소 변수 3개만 넣은 빌드를 승격해 시행일을 공개하고 `/privacy`와 `/terms`를 확인한다. Owner가 공개를 승인하면 서버의 가입, Google, 연결 해제, 비밀번호 재설정을 켜고 확인한다. 그 뒤에만 나머지 변수 5개를 넣고 같은 커밋을 다시 빌드해 승격한다. `main` 병합과 주소 변수 3개만 넣은 빌드의 승격은 Claude 연결 시험을 기다리지 않는다. 이 빌드는 Claude 연결을 준비 중으로 안내한다. 서버 주소와 `VITE_DEVAI_SIGNUP_OPEN=true`를 함께 넣은 빌드는 홈·가이드·가입·연결 화면에서 Claude 웹을 '사용 가능'으로 안내한다. 그래서 가입을 여는 빌드는 지정 계정으로 실제 Claude 웹 연결 시험을 통과하고 서버를 켜서 확인한 뒤에만 승격한다. 서버 약관 목록의 버전과 시행일은 `src/constants/terms-version.ts`, `src/constants/legal-owner-fields.ts`의 `effectiveDate`와 같아야 하고, 서버 개인정보 고지의 버전은 처리방침에 적힌 버전과 같아야 한다. 시행일 전(한국 시각 0시 기준)에는 서버가 가입을 받지 않는다.

이 화면은 스위치와 시행일에 상관없이 가입 요청에 `privacyNoticeVersion`을 보낸다. 이 필드를 아는 서버(platform-services PR 253)를 배포한 뒤에만 공개하고, 공개한 뒤에는 이 필드를 아는 서버로만 되돌린다. 더 이전 서버로 가야 하면 웹을 먼저 되돌린다. 서버 고지 버전을 1.1로 바꾼 뒤에는 이 필드를 보내지 않는 이전 웹이나 이 필드를 모르는 서버로 되돌리지 않는다. 문제가 있으면 고친 버전을 새로 배포한다.

이메일로만 가입하는 화면(RPL-673)은 기본 기능이라 따로 켜는 변수가 없다. 가입이 열린 빌드(`VITE_DEVAI_SIGNUP_OPEN=true`와 승인된 API 주소)에 언제나 나온다. 예전 변수 `VITE_DEVAI_EMAIL_SIGNUP_ENABLED`는 읽지 않으므로 Cloudflare에 남아 있어도 빌드에 영향이 없고, 지워도 된다. 공개는 다음 순서로 한다. 공개 전 조건: 이메일 로그인이 먼저 켜져 있어야 하고, 같은 버전의 탈퇴 처리 도구가 먼저 배포되어 있어야 한다. (1) 서버 코드를 배포하고 서버 설정 `PLATFORM_IDENTITY_DEVAIAUTH_PRIVACYNOTICEVERSION`은 `1.0`으로 둔다. (2) 시행일(`src/constants/legal-owner-fields.ts`의 `EMAIL_PRIVACY_EFFECTIVE_DATE`, Owner와 법률 확인으로 정한 YYYY-MM-DD)을 채운 1.1 화면을 시행 전에 예고로 게시한다. 예고 기간에도 가입 요청은 적용 중인 1.0을 보내므로 서버 1.0과 맞아 가입이 막히지 않는다. 새 승인 값 등록은 이 변경이 들어간 첫 `deploy:build` 전에 한다. (3) 시행일 당일 한국 시간 0시가 지나면 서버 설정을 `1.1`로 바꾼다. 0시 뒤에 연 화면은 1.1을 보내므로 이 변경 전까지 409 TERMS_CHANGED로 멈추고 새로고침 안내가 나온다. 0시 전에 연 화면은 1.0을 보내 서버를 바꾸기 전까지 가입되며, 연 시점의 버전 1.0으로 기록된다. 기록은 어긋나지 않는다. (4) Owner가 가입 공개를 승인하면 서버 설정을 먼저 켠다. `PLATFORM_IDENTITY_DEVAIAUTH_EMAILLOGIN_ENABLED=true`와 `PLATFORM_IDENTITY_DEVAIAUTH_EMAILSIGNUP_ENABLED=true`를 넣고(이메일 로그인이 꺼져 있으면 서버가 기동하지 않는다), `PLATFORM_IDENTITY_DEVAIAUTH_SIGNUPENABLED`가 `true`인지 확인한다. 웹을 먼저 공개하면 아이디 없는 가입 요청이 모두 400으로 거절된다. (5) 서버를 확인한 뒤, 시행일 당일 한국 시간 0시가 지나면 웹을 빌드해 공개한다. 가입이 열린 빌드는 시행일이 비어 있거나 형식이 틀리거나 오늘(한국 시간)보다 뒤이면 실패한다. 되돌릴 때는 바로 앞 Version을 다시 배포한다(6장). 서버 가입까지 닫아야 하면 그 뒤 인증 대기 시간이 지나고 끈다. 서버 고지 버전은 1.1로 두고, 처리방침 1.1은 내리지 않는다. 이메일로만 가입한 사람이 생긴 뒤에는 이메일 로그인을 끄지 않는다. 기존 가입자에게 재동의를 요구하는지는 아직 정하지 않았다(Owner와 법률 확인). 승인 값 등록과 공개는 가입 공개 승인 묶음에서 Owner가 한다.

되돌리거나 일부만 닫을 때:

- 전체를 되돌린다: 바로 앞에 승격한, 주소 변수 3개만 넣은 Version을 다시 배포한다(6장). 새 빌드가 필요 없어 가장 빠르다. 이미 만든 계정은 지워지지 않는다. Google로 가입한 사람은 이전 화면에서 로그인할 수 없다.
- Google 버튼만 숨긴다: `VITE_DEVAI_GOOGLE_BUTTON_ENABLED`를 지우고 다시 빌드해 새 Version을 승격한다. Google 화면이 남아 있어 이미 가입한 사람이 연결을 끊을 수 있다.
- Google 화면까지 끈다: `VITE_DEVAI_GOOGLE_LOGIN_ENABLED`와 `VITE_DEVAI_GOOGLE_BUTTON_ENABLED`를 함께 지우고 다시 빌드한다. 이때는 Google로 가입한 사람이 스스로 연결을 끊을 화면도 없어진다.
- 화면만 바꿔서는 서버가 닫히지 않는다. 사고로 막아야 하면 서버의 해당 기능을 먼저 끈다.
- 신규 가입만 급히 멈춘다: 서버 설정 `PLATFORM_IDENTITY_DEVAIAUTH_SIGNUPENABLED=false`로 바꾼다. 웹을 다시 빌드하지 않는다. 가입 화면에는 "지금은 가입을 처리할 수 없어요"가 나온다. Google 신규 가입과 인증번호 재발송도 함께 멈추고, 이미 가입한 사람의 로그인은 그대로다. 이미 받은 인증번호는 유효 시간 안에 쓸 수 있다. `PLATFORM_IDENTITY_DEVAIAUTH_EMAILSIGNUP_ENABLED`는 이 용도로 끄지 않는다. 끄면 인증을 기다리는 사람이 마칠 수 없고, 화면에는 입력이 틀렸다는 안내가 나온다. 서버 설정 변경은 Owner 확인을 받고 운영 세션에서 한다.

### 빌드별 주의

- 로그인·연결만 여는 빌드는 승격 전에 `DEVAI_LOGIN_ONLY_E2E=1 pnpm test:e2e`로 확인한다(가짜 API, 실제 서버를 부르지 않는다). 이 값을 빼면 이 빌드 전용 시험을 건너뛴다. 전체 명령은 README의 Verification에 있다.
- 막는 조합: `VITE_DEVAI_SIGNUP_OPEN=true`인데 승인된 API 주소가 없으면 실패한다. 가입이 닫힌 채 `VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true`여도 실패한다(Google 로그인이 새 가입으로 이어질 수 있다). Google을 켰는데 `VITE_DEVAI_DISCONNECT_ENABLED`가 `true`가 아니어도 실패한다(스스로 연결을 끊을 화면이 없다).
- Google 로그인은 스위치가 두 개다. 기본은 둘 다 꺼짐이고, 값이 정확히 `true`일 때만 켜진다.

| `VITE_DEVAI_GOOGLE_LOGIN_ENABLED` | `VITE_DEVAI_GOOGLE_BUTTON_ENABLED` | 화면에서 되는 일                                                                                                                                         | 빌드 결과                                     |
| --------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 비움                              | 비움                               | Google 화면과 버튼이 없다                                                                                                                                | 통과                                          |
| `true`                            | 비움                               | 로그인 완료·가입 확인·연결 해제 화면이 동작한다. 홈·로그인·가입 화면에는 Google 버튼과 안내가 없다. 연결 화면의 'Google로 로그인하고 연결 끊기'는 보인다 | '전체 공개 빌드 변수' 표의 조건을 지켜야 통과 |
| `true`                            | `true`                             | 위 전부 + 'Google로 계속하기' 버튼과 Google 가입 안내                                                                                                    | 위와 같음                                     |
| 비움                              | `true`                             | 없음(눌러도 로그인을 마칠 수 없다)                                                                                                                       | 실패                                          |

- 버튼을 숨기는 것은 화면 표시만 바꾼다. 서버의 Google 시작 주소를 막지 않으므로 접근 제한으로 쓰지 않는다.
- 비밀번호 재설정 화면과 로그인 화면의 링크는 `VITE_DEVAI_PASSWORD_RESET_ENABLED=true`일 때만 나온다. 서버의 재설정 기능이 열린 뒤에만 넣는다. 끄면 준비 중 안내만 보인다.
- 연결 해제 시작 버튼은 `VITE_DEVAI_DISCONNECT_ENABLED=true`일 때만 나온다. 서버의 해제 기능이 열린 뒤에만 넣는다. 끄면 Claude에서 커넥터를 제거하는 방법과 문의 주소를 안내한다.
- 로그인·연결에 쓰는 세 변수의 뜻은 아래와 같다.
  - `VITE_BETA_API_ORIGIN`: 이메일 인증·로그인·동의 API. 비면 모두 준비 중이다.
  - `VITE_MCP_SERVER_URL`: 연결 화면의 서버 주소. 비면 서버 주소와 클라이언트 ID가 모두 준비 중이고 복사할 수 없다.
  - `VITE_OAUTH_ISSUER_ORIGIN`: 동의 확정 뒤 Claude로 돌아가는 이동 주소(`OAuthPages.tsx`의 `finishWithNonce`). 비면 서버 확정까지 끝난 뒤 이동하지 못하고 실패하므로 실제 OAuth 시험 전에 반드시 넣는다.
- 가입을 여는 빌드는 `src/constants/legal-owner-fields.ts`에 빈칸이 있거나 처리방침·이용약관 본문에 대괄호로 표시한 임시 값(`[130]` 등)이 남아 있으면 실패한다(`scripts/legal-fields-gate.ts`). 가입이 닫힌 빌드는 통과한다. 빈칸이나 임시 값이 있으면 처리방침·이용약관이 초안 표시로 나온다. 지정 계정 시험용 닫힌 빌드는 Owner가 승격 때 승인하면 올릴 수 있다. 화면 시험만 할 때는 배포 폴더를 쓰지 않는 `pnpm build:e2e-mock`을 쓴다.
- 나머지는 출시 빌드에 필요 없다. `VITE_LOGIN_URL`, `VITE_LOGIN_ENABLED`, `VITE_CONSENT_TOKEN_URL`, `VITE_CONSENT_CONFIRM_URL`은 Dev AI 인증이 꺼진 이전 경로용이고, `VITE_APP_ORIGIN`은 아직 쓰는 화면이 없다. 두 Google 스위치는 위 표대로 Google 로그인을 켤 때만 `true`로 넣는다. `src/constants/google-server-check.ts`가 `false`면 `true`를 넣은 운영 빌드가 실패한다. 지금은 `true`이므로, 서버가 Google 신규 가입의 만 14세 확인과 약관 동의를 강제하는 것을 실제로 확인한 뒤에만 두 Google 스위치를 넣는다.
- Cloudflare Web Analytics는 꺼진 상태를 기준으로 한다. 켜려면 `VISIT_STATISTICS_ENABLED`를 `true`로 바꿔 안내 문구를 먼저 내보낸다.
- Production 브랜치: `main` 유지. Preview Builds와 Version URL은 OFF다.
- 배포 방식은 `versions upload`로 확정했다(Owner 결정). 이 결정은 자동 배포로 바꾸기 전까지 적용한다. 전환 뒤에는 11장을 따른다. Git 연동 Deploy command는 `pnpm dlx wrangler@4.173.1 versions upload`다. `main` 병합은 Worker 버전을 등록만 하고 운영에 반영하지 않는다.
- 사전 확인은 `pnpm dlx wrangler@4.173.1 deploy --dry-run`이다(인증 없이 설정만 확인).
- devDependency로 wrangler를 추가하지 않는다. 운영 CD를 도입할 때 고정한다(esbuild·workerd 빌드 스크립트 허용 결정이 먼저 필요).
- Node 22.23.1, pnpm 11.15.1은 `.nvmrc`·`.node-version`·`packageManager`·CI와 이미 일치한다(변경 없음).
- 이 저장소에는 배포를 실행하는 워크플로가 없다. Git 연동 설정은 Infra가 대시보드에서 한다.

### 서버를 먼저 배포한다 (RPL-557, RPL-631)

이 웹은 가입 요청에 `ageConfirmed`·`termsAgreed`·`termsVersion`을, Claude 연결 요청에서 온 로그인에 `interactionUid`를 함께 보낸다. 서버는 모르는 필드를 400으로 거절하므로, 이 필드를 받는 서버가 없으면 가입과 연결용 로그인이 실패한다.

1. 위 필드를 받는 서버를 배포하고 응답을 확인한다. 그전에는 이 웹 버전을 운영으로 승격하지 않는다(`main` 병합과 버전 등록만으로는 운영이 바뀌지 않는다).
2. 이어서 바로 웹 버전을 승격한다. 서버 배포와 새 웹 승격 사이에는 새 Claude 연결이 거부되므로 두 작업 사이를 비우지 않는다. 승격할 Version과 되돌릴 Version(6장)을 서버 배포 전에 준비해 둔다. 이때 `VITE_DEVAI_PASSWORD_RESET_ENABLED`는 비워 둔다.
3. 서버의 비밀번호 재설정 기능이 열린 것을 확인한 뒤 스위치를 `true`로 넣어 다시 빌드하고 승격한다.

Google 로그인(`VITE_DEVAI_GOOGLE_LOGIN_ENABLED`, `VITE_DEVAI_GOOGLE_BUTTON_ENABLED`)은 위 순서와 별개이며 아래가 모두 끝나기 전에는 켜지 않는다. `src/constants/google-server-check.ts`가 `true`이므로 빌드 검사는 이 순서를 대신 막아 주지 않는다.

- 서버가 Google 신규 가입의 연령 확인과 약관 동의를 강제하고, `/login/google/confirm`으로 돌려보내는 것을 확인한다.
- 개인정보 처리방침의 Google 항목이 실제 서버와 같은지 다시 확인하고 법률 확인을 받는다.
- Google로 가입한 사람이 스스로 Claude 연결을 끊을 수 있음을 실제 서버에서 확인한다. 화면은 `VITE_DEVAI_DISCONNECT_ENABLED`와 Google 스위치를 모두 켠 빌드에만 나온다.

- 문제가 생기면 웹을 이전 버전으로 먼저 되돌린 뒤 서버를 되돌린다. 서버를 먼저 되돌리면 새 웹의 가입과 연결용 로그인이 실패한다. 웹만 되돌린 동안에도 새 Claude 연결은 거부되므로, 이어서 서버를 되돌리거나 고친 웹을 다시 승격한다.
- 서버의 약관 버전은 `src/constants/terms-version.ts`와 같아야 한다. 다르면 모든 가입이 "약관이나 개인정보 처리방침이 바뀌었습니다"에서 멈춘다. 처리방침 버전만 달라도 새 가입이 멈춘다.

## 5. 검증 상태

- 로컬 빌드와 `pnpm verify`: 이 PR에서 실행.
- `wrangler deploy --dry-run`(4.173.1): 성공. dist 12개 파일 읽음, binding 없음, 인증 불필요.
- 로컬 `wrangler dev --local`(4.173.1, 2026-12-15 측정): `/beta` → 307(`Location: /beta/`) → `/beta/` 200. `/connect` → 307(`/connect/`) → 200. `/`, `/oauth/disconnect`, `/no-such-path` → 200. 보안 헤더 4개는 #24 측정에서 위 경로들에 확인했다. 이번 PR에서 헤더는 다시 측정하지 않았다.
- 위험(알려진 한계): 존재하지 않는 `/assets/*.js`도 SPA shell(200 HTML)을 받는다. 배포 직후 버전 불일치 때 JS 요청이 HTML로 응답될 수 있다. `not_found_handling` 옵션의 범위라서 이번 PR에서는 막지 않았다. 배포 후 확인 항목으로 둔다.
- 실제 배포, 도메인 연결, 프리뷰, 실배포 헤더 확인: NOT_RUN(Owner Gate).

## 6. 현재 공개 방식: 버전 등록(`versions upload`)과 운영 반영 (Owner 결정)

- 지금 적용 중인 방식이다. 11장의 자동 배포는 아직 켜지 않았고, 이 장의 방식은 그대로다. 자동 배포로 바꾸기 전까지 적용하며, 전환 뒤에는 11장을 따른다.
- 확정 방식: `versions upload`. 자동 배포 대신 버전만 등록하고, 운영 반영은 Owner가 승인한 Version ID를 따로 승격한다.
- `main` 병합: 자동 빌드와 Worker 버전 등록만 한다. 운영 주소의 응답은 바뀌지 않는다.
- 승격 직전 필수 확인(하나라도 안 되면 승격하지 않는다):
  1. 지금 운영에 반영된 Version ID를 대시보드에서 확인해 8장 기록에 적는다.
  2. 대시보드의 버전 목록에서 그 Version을 다시 선택해 배포할 수 있는지 본다. 확인만 하고 배포는 누르지 않는다.
- 운영 반영: Owner 승인 뒤 지정된 Version ID를 승격한다. 대시보드 Deploy 또는 `pnpm dlx wrangler@4.173.1 versions deploy <version-id>`를 쓴다(실제 실행 시 NOT_RUN).
- 버전 기록 항목: Version ID, Merge SHA(등록된 `main` 커밋), 승격자, 시각.
- 공개 범위:
  - Production branch: `main`.
  - Preview Builds: OFF.
  - Version URL: OFF.
  - workers.dev: OFF(`wrangler.jsonc`의 `workers_dev: false`와 대시보드 설정이 같아야 한다).
- 문서만 바꾼 PR은 JS 해시가 같아도 운영 반영 여부를 판정할 수 없다. 운영 반영 판정은 Version ID와 Merge SHA 기록으로만 한다.
- 향후: main 보호와 승격 승인 체계가 실제로 강제되면 운영 자동 배포 복귀를 검토한다. 지금은 복귀하지 않는다.

## 7. 배포 전 민감정보 검사 (실제 dist 기준)

CI의 Leakage 검사 PASS는 Secret 검사 완료가 아니다. 배포 전에 실제 `dist/`에서 아래 두 검사를 실행한다. 두 검사 모두 원문 값을 출력하지 않고 파일명과 검출 유형만 출력한다.

### 7.1 키·토큰 형식 검색

종료 코드를 구분한다. `0` = 검출 없음, `3` = 검출(배포 중단, 파일 검토), `2` = 실행 오류(`dist` 없음 포함, 배포 중단). `2`는 "검출 없음"이 아니다. 검사가 실행되지 않은 것이다.

```bash
#!/usr/bin/env bash
# 배포 전 민감정보 검사. 원문은 출력하지 않는다(파일명과 검출 유형만).
# 종료 코드: 0 = 검출 없음, 3 = 검출(검토 후 배포 중단), 2 = 실행 오류(dist 없음 포함, 배포 중단)
set -u
test -d dist || { echo "ERROR: dist 디렉터리 없음 (빌드 먼저)"; exit 2; }
status=0
check() { # $1 = 유형 이름, $2 = 정규식
  local files rc
  files=$(grep -rlIE -- "$2" dist 2>/dev/null); rc=$?
  case $rc in
    0) echo "DETECTED $1: $(printf '%s\n' "$files" | wc -l | tr -d ' ')개 파일"; printf '%s\n' "$files"; status=3 ;;
    1) echo "OK $1: 검출 없음" ;;
    *) echo "ERROR $1: grep 실행 오류(rc=$rc)"; exit 2 ;;
  esac
}
check private-key 'BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY'
check aws-key 'AKIA[0-9A-Z]{16}'
check stripe-like 'sk_(live|test)_[A-Za-z0-9]{10,}'
check github-token 'ghp_[A-Za-z0-9]{20,}'
check bearer-literal 'Bearer [A-Za-z0-9._~+/=-]{20,}'
check client-secret-literal 'client_secret["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']{8,}'
exit $status
```

- 검출 유형의 판정 기준:
  - `private-key`, `aws-key`, `stripe-like`, `github-token`: 정상 코드에 나오지 않는 형식이다. 검출되면 배포를 중단한다.
  - `bearer-literal`: `Bearer ` 뒤에 20자 이상의 리터럴 값이 올 때만 검출한다. 정상 코드는 `` `Bearer ${token}` `` 처럼 변수가 뒤따르므로 제외된다. 예: `disconnect-handoff`의 Authorization 헤더 구성은 템플릿이라 검출되지 않는다.
  - `client-secret-literal`: `client_secret` 키 뒤에 긴 따옴표 문자열이 올 때만 검출한다. 키 이름만 있는 정상 코드는 제외된다.
- `password`는 로그인 화면 라벨에 있으므로 자동 판정하지 않는다. 사람이 확인한다.
- 검출(`3`)이면 파일을 열어 검토한다. 정상 코드 오탐이면 위 기준을 고치고, 판정 근거를 배포 기록(8장)에 남긴다. 원문 토큰은 어디에도 옮기지 않는다.

### 7.2 번들의 https 주소 허용 목록 검사

번들에 든 `https://`·`http://` 주소 중 허용 목록 밖의 것을 찾는다. 출력이 비어 있어야 통과다. 한 줄이라도 나오면 배포를 중단하고 검토한다.

```bash
grep -rhoE 'https?://[^"'"'"' )<>`]+' dist | sort -u \
  | grep -vE '^(https://api\.devai\.ranikunlabs\.com(/|$)|https://devai\.ranikunlabs\.com(/|$)|https://mcp\.devai\.ranikunlabs\.com/mcp(/|$)|https://oauth\.devai\.ranikunlabs\.com(/|$)|https://github\.com/ranikun-labs/oh-my-ai(/|#|$)|https://claude\.ai/customize/connectors$|http://www\.w3\.org(/|$)|https://react\.dev(/|$)|https://reactrouter\.com(/|$)|http://localhost$)'
```

허용 목록은 네 종류로 나눈다.

- API 전송 목적지 허용 목록(fetch 대상): FE `https://devai.ranikunlabs.com`, Beta API `https://api.devai.ranikunlabs.com`, MCP `https://mcp.devai.ranikunlabs.com/mcp`. API origin 허용 범위는 이 목록이 전부다. 넓히지 않는다.
- 화면 이동 주소(fetch 대상 아님): `https://oauth.devai.ranikunlabs.com` 하나(Owner 승인 2026-12-22, RPL-603). 연결 해제와 동의 뒤에 브라우저가 이동하는 주소다. 근거: `src/lib/beta-api/disconnect-handoff.ts`(`OAUTH_HOST`), `src/pages/beta/OAuthPages.tsx`(`finishWithNonce`). 하위 도메인·wildcard·다른 Origin으로 넓히지 않는다.
- 공개 링크 허용 목록(사용자가 누르는 링크, 전송 대상 아님): `https://github.com/ranikun-labs/oh-my-ai`와 그 `#readme`·`#ai-설치-가이드` 앵커. 근거: `src/constants/availability.ts`(`LOCAL_HARNESS_DOCS_URL`, `LOCAL_HARNESS_INSTALL_GUIDE_URL`), `src/pages/beta/BetaLandingPage.tsx`의 Local Harness 링크.
  - `https://claude.ai/customize/connectors`(정확히 이 주소만): Claude 커넥터 설정 화면. 근거: `src/constants/claude-links.ts`.
- 코드 내 문자열(네트워크 목적지 아님): `http://www.w3.org`(SVG 네임스페이스), `https://react.dev`·`https://reactrouter.com`(라이브러리 문서 문자열), `http://localhost`(URL 기본 base 문자열).

2026-12-15 로컬 `dist` 실행 결과: 7.1은 6개 검사 모두 검출 없음(종료 0). 7.2는 허용 목록 밖 주소 0건. 같은 스크립트를 검출 픽스처(가짜 패턴, 실제 키 아님)에 돌리면 종료 3, `dist` 없이 돌리면 종료 2가 나온다.

## 8. 배포 기록과 복구

배포마다 아래를 기록한다.

- Merge SHA(등록된 `main` 커밋 전체 SHA)와 배포 산출물의 Git SHA.
- `dist` 해시: `find dist -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum`.
- 승격 직전 운영 Version ID(되돌릴 대상)와, 대시보드에서 다시 고를 수 있음을 확인한 시각. 승격 전에 적는다.
- Workers Version ID(`versions upload` 출력의 값, 승격할 때 지정한 값).
- 승격자(Owner 승인자)와 승격 시각.
- 최초 배포 기록: 2026-12-15, Owner 승인 배포. Version ID와 Merge SHA는 실제 배포 때 채운다.

복구(rollback):

- 이전 버전이 있으면 위에 적어 둔 승격 직전 Version ID를 `versions deploy`로 다시 승격한다. 운영 반영과 같은 방식이다. 명령과 동작은 배포 전에 Infra가 실제 CLI에서 확인한다(NOT_RUN).
- 최초 배포는 되돌릴 이전 버전이 없다. 이때 공개를 멈추는 방법을 미리 적는다. workers.dev 비활성화(`workers_dev: false`), Preview 비활성화, 연결된 route·custom domain이 있으면 해제. 방법은 Infra가 대시보드에서 확인한다(NOT_RUN).

## 9. 배포 후 Smoke Test

배포 후 실제 운영 주소에서 아래를 확인해야 배포 완료로 본다. 모두 NOT_RUN 상태다.

- 대상 경로: `/`, `/beta`(가입 화면으로 이동), `/privacy`, `/terms`, `/connect`, `/login`, `/beta/signup`, `/beta/verify-email`, `/invite`, `/oauth/consent`, `/oauth/disconnect`.
  - 직접 접근과 새로고침이 200(SPA shell)으로 열리는지 확인한다.
  - trailing slash 처리(`/connect` → `/connect/`)와 fragment(`/connect#disconnect`) 보존을 확인한다.
  - `/beta`는 정적 파일이 없으므로 200(SPA shell)으로 열리고 화면이 `/beta/signup`으로 이동해야 한다. 위 5장의 307 측정은 신청 화면이 정적 파일이던 때의 기록이다.
- 가입이 닫힌 빌드면 `/beta/signup`에 입력 칸이 0개이고 준비 중 안내가 보이는지 확인한다. `/beta/verify-email`은 이미 가입한 사람이 쓰므로 화면이 열려야 한다.
- 연결용 로그인 주소: 가짜 값 4개를 붙인 `/login?clientId=smoke&interactionUid=smoke&bindingHash=<0을 64개>&scope=smoke`를 연다. `/login/`으로 이동한 뒤에도 주소에 네 값이 그대로 남아야 한다. 실제 연결 값은 쓰지 않고 로그인도 하지 않는다.
- 자산: JS·CSS·폰트 응답이 200이고 올바른 `Content-Type`(`text/javascript`, `text/css`, `font/*`)인지 확인한다.
- 보안 헤더 4개가 모든 응답에 있는지 확인한다: `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`.
- `Content-Security-Policy-Report-Only`가 HTML 응답에 있고 값이 `public/_headers`와 같은지 확인한다. 이 헤더는 막지 않는다. 배포 후 위반은 브라우저 개발자 도구 콘솔에서만 본다(신고 주소 없음).
- 기능 OFF 상태에서 브라우저 요청 0건(외부 API·OAuth·MCP 호출 없음).
- 출시 빌드에서 화면의 클라이언트 ID가 서버 `OAUTH_CLIENT_ID`와 같은지 대조한다.
- Starter 문구 0건, 페이지 오류 0건.
- Preview URL과 workers.dev 주소가 공개되지 않는지 확인한다.

## 10. 알려진 한계

- 존재하지 않는 `/assets/*.js`도 SPA shell(200 HTML)을 받는다. 배포 직후 버전 불일치 때 JS 요청이 HTML로 응답될 수 있다. `not_found_handling` 옵션의 범위라서 이 PR에서는 막지 않았다. 9장의 자산 확인으로 배포 후 점검한다.

## 11. 공개 DEV 웹 자동 배포 전환 준비 (RPL-647, 아직 켜지 않음)

확정 사실(Owner):

- 별도 PROD 서버와 PROD 웹은 아직 없다. Worker `devai`(https://devai.ranikunlabs.com)가 지금의 공개 DEV 웹이며 Open Beta를 제공한다.
- 이메일 가입, 비밀번호 재설정, Google 로그인·가입, 연결 해제는 이미 공개되어 실제로 쓰인다.
- 목표: `dev` 병합 뒤 `devai`에 자동 배포한다. 정식 출시 때 이 공개 DEV 웹을 PROD로 삼는다. 지금은 새 PROD를 만들지 않는다.
- 따라서 전환 뒤에는 `dev` 병합이 곧 이용자가 쓰는 화면의 변경이다.

### 11.1 지금과 바뀔 상태

| 항목                | 지금 (6장 기준)                             | 전환 후                                                                                                                | Cloudflare 실제 값 |
| ------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 대상 Worker         | `devai` (공개 DEV 웹)                       | 같음                                                                                                                   | 확인 필요          |
| Production branch   | `main`                                      | `dev`                                                                                                                  | 확인 필요          |
| Build command       | 확인 필요 (저장소에 정의 없음)              | `pnpm install --frozen-lockfile && pnpm deploy:build`                                                                  | 확인 필요          |
| Deploy command      | `pnpm dlx wrangler@4.173.1 versions upload` | `pnpm dlx wrangler@4.173.1 deploy`                                                                                     | 확인 필요          |
| 빌드 변수           | 지금 공개 빌드의 변수 8개                   | 공개 변수 8개는 바꾸지 않는다(11.4의 이름·값과 같은지 확인). 승인 값 `DEVAI_LEGAL_APPROVED_SHA256`만 새로 넣는다(11.8) | 확인 필요          |
| Preview·workers.dev | OFF (`wrangler.jsonc`)                      | OFF                                                                                                                    | 확인 필요          |

- `deploy:build`는 format·lint·typecheck·test를 공개 변수를 뺀 환경에서 돌린다. 배포할 `dist`는 원래 변수로 만든 뒤 `verify:leakage`를 돌린다. 어느 단계든 실패하면 0이 아닌 코드로 끝나 배포가 멈춘다. 공개 변수가 있는 환경에서 `pnpm verify`를 그대로 쓰면 시험이 실패하므로 Build command에는 `pnpm deploy:build`를 넣는다.
- 지금의 Deploy command가 `versions upload`이므로 `main` 병합은 Version만 등록하고 공개하지 않는다(6장). 현재 공개 중인 Version을 누가 어떻게 승격했는지는 확인 필요다.

### 11.2 Owner가 Cloudflare에서 누를 것

0. 법률 승인 값 `DEVAI_LEGAL_APPROVED_SHA256`을 빌드 변수에 먼저 넣는다(11.8). 값이 없으면 `deploy:build`가 실패한다.
1. Build command를 `pnpm install --frozen-lockfile && pnpm deploy:build`로 넣는다. 검사가 실패하면 배포가 멈춘다.
2. Production branch를 `dev`로 바꾼다.
3. Deploy command를 `pnpm dlx wrangler@4.173.1 deploy`로 바꾼다. 한 단계로 공개되고, 출력된 Version ID를 6장·8장에 적는다.

공개 변수 8개는 바꾸지 않는다. Preview와 workers.dev는 OFF 그대로다. 전환 전에 지금 공개 중인 Version ID를 8장에 적는다. 되돌릴 때 쓴다.

### 11.3 위험과 막는 방법

| #   | 위험                                                                                                                                                          | 막는 방법                                                                                                                                                                                                                                                   | 상태                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 1   | 검사가 실패한 커밋이 공개된다. Workers Builds는 GitHub CI를 기다리지 않는다. `pr-verify.yml`의 `push`는 `main`만 대상이라 dev 병합 커밋에는 검사 기록이 없다. | Build command에 `pnpm deploy:build`를 넣어 실패하면 배포를 멈춘다. `dev` push를 워크플로에 추가하는 것은 11.5 제안.                                                                                                                                         | Owner 설정 필요                                                 |
| 2   | 공개 변수가 빠지면 4개는 빌드가 실패하고, 4개는 빌드가 통과하면서 그 기능만 조용히 빠진다. 변수는 대시보드에만 있어 저장소가 알 수 없다.                      | `deploy:build`가 8개 중 하나라도 없으면 빠진 이름만 알리고 실패한다(값은 출력하지 않는다). 검사가 실패해도 변수는 지우지 않는다. 원인을 고친 뒤 다시 실행한다. 켜기 전에 11.4의 확인 목록을 본다.                                                           | 검사 구현됨, Owner 설정 확인 필요                               |
| 3   | 허브 변수가 들어가면 미완성 기능이 공개된다.                                                                                                                  | `deploy:build`는 허브 변수가 하나라도 있으면 실패한다. `pnpm build`만 쓰면 `scripts/document-hub-gate.ts`가 스위치가 켜진 빌드를 거부하고, `check-hub-off-bundle`이 꺼진 빌드의 후보 문구를 센다. API 변수만 넣으면 빌드는 통과하지만 허브는 열리지 않는다. | 검사 구현됨                                                     |
| 4   | 공개 후 문제가 나면 되돌려야 한다. 되돌리면 이용자 화면이 바로 바뀐다.                                                                                        | 8장에 적은 전환 직전 Version ID로 `versions deploy <ID>`를 쓴다. 되돌리기 순서는 11.6.                                                                                                                                                                      | 절차 있음, 실행은 NOT_RUN                                       |
| 5   | 되돌린 뒤 다음 `dev` 병합이 다시 공개해 되돌림을 덮는다.                                                                                                      | 자동 공개를 멈추는 공식 방법은 Deploy command를 `versions upload`로 바꾸는 것이다. 되돌리기 순서 2단계에서 진행 중인 빌드를 끝내거나 취소한다. 원인을 고친 뒤 다시 켠다.                                                                                    | 확인 필요                                                       |
| 6   | 아직 서버에 없는 새 기능 화면이 `dev`에 병합되면 바로 공개된다. 웹이 서버보다 먼저 나간다(4장 "서버를 먼저 배포한다").                                        | 새 기능은 스위치를 끈 상태로 병합한다. 서버 배포와 확인 뒤 Owner가 해당 변수를 추가해 켠다. 변수 추가는 별도 Owner 승인 항목이다.                                                                                                                           | 절차로만 막음                                                   |
| 7   | 병합 승인이 standing이라 `dev` 병합이 Owner 확인 없이 이용자 화면을 바꿀 수 있다.                                                                             | 병합 전에 11.4의 확인 목록을 본다.                                                                                                                                                                                                                          | 절차로만 막음                                                   |
| 8   | 개인정보 처리방침·이용약관·시행일이 병합만으로 발효된다.                                                                                                      | 배포 빌드가 법률 문구 지문(11.8)을 승인 값과 대조한다. 값이 다르거나 없으면 빌드가 실패해 공개되지 않는다. 승인 값을 Owner가 넣기 전까지 자동 공개는 켜지 않는다.                                                                                           | 구현됨(`deploy:build`). 변수 설정과 승인 절차는 Owner 확인 필요 |

### 11.4 켜기 전과 첫 공개 뒤 확인

켜기 전(Cloudflare 대시보드와 로컬에서 확인한다):

- 빌드 변수 8개의 이름과 값이 아래 표와 같다. 값은 공개 주소와 스위치이며 비밀값이 아니지만, 로그나 PR 본문에 옮기지 않는다.
- 문서 허브 변수 두 개(`VITE_DEVAI_DOCUMENT_HUB_ENABLED`, `VITE_DEVAI_DOCUMENT_HUB_API`)가 대시보드에 없다.
- 법률 승인 값 `DEVAI_LEGAL_APPROVED_SHA256`이 대시보드에 있고, 승인된 문구 리비전에서 `pnpm legal:hash`로 나온 값과 같다(11.8).
- `git diff --name-only origin/main origin/dev`로 변경 파일을 본다. 법률 파일(`scripts/legal-hash.mjs`의 `LEGAL_FILES` 목록에 있는 파일)이 변경 목록에 있으면 중단하고 Owner에게 확인받는다.
- 이용자가 보는 화면 변경을 Owner에게 목록으로 보인다.

| 변수                                | 값                                      | `pnpm build`만 썼을 때 없으면                                                                                                         | `deploy:build`(자동 배포) |
| ----------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `VITE_BETA_API_ORIGIN`              | `https://api.devai.ranikunlabs.com`     | `VITE_DEVAI_SIGNUP_OPEN=true`이면 빌드 실패(`[signup-gate]`). 아니면 통과하고 로그인·인증이 준비 중으로 바뀐다(조용히 빠짐)           | 실패                      |
| `VITE_MCP_SERVER_URL`               | `https://mcp.devai.ranikunlabs.com/mcp` | 통과. 연결 화면에서 서버 주소를 복사할 수 없다(조용히 빠짐)                                                                           | 실패                      |
| `VITE_OAUTH_ISSUER_ORIGIN`          | `https://oauth.devai.ranikunlabs.com`   | 통과. 허용 뒤 Claude로 돌아가지 못한다(조용히 빠짐)                                                                                   | 실패                      |
| `VITE_DEVAI_SIGNUP_OPEN`            | `true`                                  | `VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true`이면 빌드 실패(`[signup-gate]`). 아니면 통과하고 가입이 준비 중이다(조용히 빠짐)                | 실패                      |
| `VITE_DEVAI_DISCONNECT_ENABLED`     | `true`                                  | `VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true`이면 빌드 실패(`[google-gate]`). 아니면 통과하고 연결 해제 대신 제거 안내가 나온다(조용히 빠짐) | 실패                      |
| `VITE_DEVAI_PASSWORD_RESET_ENABLED` | `true`                                  | 통과. 재설정 화면이 준비 중으로 나온다(조용히 빠짐)                                                                                   | 실패                      |
| `VITE_DEVAI_GOOGLE_LOGIN_ENABLED`   | `true`                                  | `VITE_DEVAI_GOOGLE_BUTTON_ENABLED=true`이면 빌드 실패(`[google-gate]`). 아니면 통과하고 Google 화면이 없다(조용히 빠짐)               | 실패                      |
| `VITE_DEVAI_GOOGLE_BUTTON_ENABLED`  | `true`                                  | 통과. Google 버튼만 숨는다(조용히 빠짐)                                                                                               | 실패                      |

- 8개가 모두 빠져도 `pnpm build`는 통과한다. 그래서 `deploy:build`가 8개를 먼저 확인한다. 주소 3개는 승인 값(`src/lib/beta-api/origin.ts`)과 같은지도 확인한다.
- 첫 공개 뒤 확인(9장 smoke와 함께 본다):
  - `/privacy`와 `/terms`: 각각 처리방침과 이용약관 문서가 열린다(두 경로가 서로 바뀌지 않았는지 본다).
  - `/beta/signup`: 이메일 입력 칸이 보인다.
  - `/login`: Google 단추와 비밀번호 재설정 링크가 보인다.
  - `/connect`: 서버 주소를 복사할 수 있고 연결 해제 시작 버튼이 보인다.
  - `/documents`: '페이지를 찾을 수 없어요'가 나온다. 허브 스위치가 꺼진 빌드에서는 이 경로가 붙지 않아 `src/app/AppRouter.tsx`의 404 화면이 나온다.

### 11.8 법률 문구 승인 값 (`DEVAI_LEGAL_APPROVED_SHA256`)

- 변수 이름은 `DEVAI_LEGAL_APPROVED_SHA256`이다. `VITE_`로 시작하지 않으므로 화면 번들에 들어가지 않는다. 값은 SHA-256 64자리 소문자 16진수다.
- 해시 대상은 `scripts/legal-hash.mjs`의 `LEGAL_FILES` 18개 파일이다. 처리방침·이용약관 문구, 시행일, 버전, 문서 허브 후보 문구, 법률 화면이 쓰는 표시 규칙을 포함한다. 목록 빠짐은 `scripts/legal-hash.test.mjs`가 법률 화면 진입 파일부터 정적 import, 다시 내보내기, 동적 import, json 가져오기를 따라가 막는다. 저장소 안 import를 찾지 못하면 시험이 실패한다. 제외한 파일(`routes.ts`)은 이유와 함께 `LEGAL_EXCLUDED`에 적는다.
- 승인 절차:
  1. 약관·처리방침 변경을 Owner가 승인한다.
  2. 승인된 커밋에서 `pnpm legal:hash`를 실행해 64자리 값을 얻는다. 이 명령은 읽기 전용이다.
  3. Owner가 Cloudflare 빌드 변수 `DEVAI_LEGAL_APPROVED_SHA256`에 그 값을 넣는다. 값은 PR 본문과 로그에 옮기지 않는다.
  4. 그 뒤 빌드(자동 배포 또는 수동)를 진행한다.
- 이메일 가입 스위치가 꺼진 `pnpm build`에는 이 검사가 없다. 스위치를 켠 빌드는 `pnpm build`에서도 승인 값과 안내 검사를 한다. 자동 배포의 Build command는 `pnpm deploy:build`여야 한다.
- 해시는 비밀값이 아니지만, 승인 기준을 Cloudflare 한 곳에 두려고 PR과 빌드 로그에 적지 않는다.
- 주석이나 서식만 바꿔도 해시가 바뀐다. 그때도 새 승인 값이 필요하다.
- 값이 없거나 형식이 틀리거나 법률 파일을 읽지 못하면 `deploy:build`가 다른 검사보다 먼저 실패한다. 값이 다르면 실패한다. 실패 메시지는 해결 방법만 말하고 값은 출력하지 않는다.
- 약관이 바뀌었는데 값을 바꾸지 않으면 자동 배포가 멈춘다. 의도된 동작이다. 멈춘 상태에서 공개 변수를 지우지 않는다.
- 막지 못하는 경우: (a) Cloudflare 설정 권한이 있는 사람이 승인 없이 값을 바꾼 경우, (b) 승인 값을 잘못된 리비전의 해시로 넣은 경우, (c) 해시 대상 밖의 문구(서버 쪽 약관 등)가 바뀌는 경우, (d) 해시 대상 밖의 코드가 법률 화면의 연결이나 표시를 바꾸는 경우(`src/app/AppRouter.tsx`의 `/privacy`·`/terms` 연결, `src/constants/routes.ts`의 주소, 공통 스타일 등). 이 넷은 Owner 확인과 리비전 기록으로만 잡는다.

### 11.5 저장소에서 할 일 (제안, 이번 PR에서 바꾸지 않음)

- `.github/workflows/pr-verify.yml`의 `push` 대상에 `dev`를 추가해 dev 병합 커밋에도 검사 기록이 남게 한다. 워크플로 변경은 Owner 병합 경로로 따로 묶는다.
- 법률 파일 보호(11.3 항목 8)는 CODEOWNERS와 `dev` 보호 규칙이 필요하므로 Owner 설정과 함께 정한다.

### 11.6 전환 절차와 되돌리기

1. 켜기 전: 지금 공개 중인 Version ID를 8장에 적는다. 11.4의 확인을 끝낸다.
2. Owner가 Cloudflare에서 11.2의 설정을 바꾼다.
3. 첫 공개 확인: `dev` 병합 뒤 대시보드에 새 Version이 생겼는지 본다. 11.4 확인과 9장 smoke를 한다.
4. 되돌리기(순서대로):
   1. Deploy command를 `pnpm dlx wrangler@4.173.1 versions upload`로 바꾼다. 이후 병합은 공개하지 않는다. 자동 공개를 멈추는 공식 방법이다.
   2. 진행 중인 빌드가 있으면 취소하거나 끝날 때까지 기다린다. 끝나기 전에 되돌리면 그 빌드가 나중에 공개할 수 있다.
   3. `pnpm dlx wrangler@4.173.1 versions deploy <8장에 적은 Version ID>`로 되돌린다.
   4. 활성 Version이 되돌린 ID인지 대시보드에서 확인하고, 9장 smoke를 다시 본다.
5. 원래 방식으로 복귀: Production branch `main`, Deploy command `versions upload`로 되돌린다. Build command는 원래 값으로 되돌린다.

### 11.7 확인 못 한 것 (NOT_RUN)

- Cloudflare 실제 값 전부: 대상 Worker 설정, 3개 설정의 현재 값, 빌드 변수 8개의 실제 대시보드 값, 지금 공개 중인 Version ID.
- Workers Builds의 빌드 환경(Node·pnpm 설정 방식)과 진행 중 빌드 취소 방법.
- 실제 배포, 되돌리기 명령 실행, 9장 smoke, 11.4의 첫 공개 뒤 확인.
