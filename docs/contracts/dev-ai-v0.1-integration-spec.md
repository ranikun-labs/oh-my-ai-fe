# Dev AI V0.1 FE·BE 통합 Spec (초안 r1)

- 상태: 초안. 계약 관리 Dev AI MCP Main, 검토 Identity·Design v2·Infra.
- 공통 인증 계약 정본: harness-foundation-docs docs/contracts/backend-service-foundation/platform-v2-auth-contract.md (main fcc0423, RPL-447). 이 문서는 그 내용을 복사하지 않고 링크한다.
- 관련 Jira: RPL-464(Beta), RPL-447(해제 계약), RPL-448(OAuth 모듈), RPL-282.
- 표기: 확정(Owner 결정 또는 병합된 계약) / 구현(병합된 코드 있음. 미병합 PR은 '미구현'으로 두고 PR 번호와 브랜치 위치를 함께 적는다) / 제안(이 Spec이 정하는 값, 검토 대상) / 미정(결정 필요).
- 비밀값·계정 ID·ARN·실제 URL은 적지 않는다. 값은 환경 변수 이름으로만 적는다.

## 0. 출시 흐름과 완료 기준

홈페이지 → Beta 신청 → Owner 수동 승인 → SES 초대 메일 → 초대 확인·수락 → Identity 가입·로그인 → 이용 자격 → OAuth 동의 → Claude MCP 연결 → 대표 호출(knowledge_resolve) → 토큰 갱신 → 연결 해제.
V0.1은 실제 사용자가 DEV 환경에서 이 흐름을 끝까지 통과해야 완료로 본다(§9). CI 통과, PR 병합, 화면 완성은 완료가 아니다.

## 1. Origin과 환경 (제안)

| 이름(FE 상수 / 서버 env)                         | 의미                          | 값                        |
| ------------------------------------------------ | ----------------------------- | ------------------------- |
| APP_ORIGIN                                       | FE(홈·/beta·/invite·/connect) | 미정 (도메인 구매 후)     |
| BETA_API_ORIGIN                                  | Beta Lambda 공개 API          | 미정                      |
| OAUTH_ISSUER_ORIGIN                              | OAuth Lambda (AS)             | 미정                      |
| MCP_SERVER_URL (mcpServerUrl)                    | MCP Lambda /mcp               | 미정                      |
| SHARED_IDENTITY_AUTH_URL (sharedIdentityAuthUrl) | Identity 가입·로그인 진입     | 미정 (Identity 확인 필요) |

- 제안: 모든 Origin은 같은 등록 도메인 아래 HTTPS 하위 도메인으로 둔다(같은 site). 그래야 beta_signup_ticket 쿠키(SameSite=Lax)가 FE의 credentials 요청에 실린다.
- CORS(제안): Beta API는 APP_ORIGIN 1개만 허용하고 Access-Control-Allow-Credentials: true를 쓴다. FE는 credentials: 'include'로 요청한다. *는 금지한다.
- 미검증: Origin 검사만으로 CSRF 방어가 끝났다고 보지 않는다. 실제 쿠키 속성·인증 방식(세션 쿠키/Bearer)과 함께 연결 PR에서 검증해야 한다.
- 환경: V0.1은 DEV 하나로 E2E를 한다. stage/prod 분리는 후속 로드맵이다.
- 기능 스위치(확정): OAUTH_MCP_AUTH, BETA_PUBLIC_API(FE BETA_PUBLIC_API_ENABLED)는 모든 활성화 Gate를 통과하고 Owner가 활성화를 승인할 때까지 OFF다. 켜는 주체는 Owner 승인 뒤 MCP Main이다.
- 미정: BETA_PUBLIC_API의 서버 env 이름, Beta 테이블·SES·허용 Origin env 이름. 연결 PR에서 정한다.
- Origin 확정(MCP 확정, RPL-519): FE https://devai.ranikunlabs.com · Beta API https://api.devai.ranikunlabs.com · MCP https://mcp.devai.ranikunlabs.com/mcp · OAuth issuer는 https://oauth.devai.ranikunlabs.com(RPL-447 Owner 결정 2026-12-15, `src/lib/beta-api/origin.ts`의 승인 상수 `APPROVED_OAUTH_ISSUER_ORIGIN`). `VITE_OAUTH_ISSUER_ORIGIN` 값이 이 상수와 정확히 같을 때만 쓰고 다르거나 비면 null이라 허용 확정의 nonce 이동이 막힌다. 계약 미발효이므로 Owner 확인 전 활성화 금지.
  - CORS: Beta API는 FE Origin 한 개와 정확히 일치할 때만 허용하고 credentials를 포함한다. FE fetch는 credentials: 'include'로 보낸다. CSRF 검증은 유지한다.
  - 코드 상수와 env 기본값은 이 값으로 바꾸지 않는다. 빌드 주입 값으로만 넣고, 기능 스위치 OFF 동안 호출은 0건이다.
- 클라이언트 변수명(확정): VITE_APP_ORIGIN, VITE_BETA_API_ORIGIN, VITE_OAUTH_ISSUER_ORIGIN, VITE_MCP_SERVER_URL. 값은 빌드 시 주입하고 저장소에 값을 쓰지 않는다. 값이 비어 있으면 null로 처리한다.
- Beta API 경로(확정, 기존 Spec 경로 그대로): POST /beta/apply, /beta/invite, /beta/invite/accept, /beta/signup/state.
- 호스팅(제안): Cloudflare Pages(무료 플랜), main 브랜치, 정적 SPA. 실제 배포는 Owner Gate다.
- 결정 기록: 2026-12-14 V0.1 도메인·문의처·Intro 재사용 결정(Owner 위임, Jira RPL-519).

## 2. Beta 신청

| 항목      | 내용                                                                                                                 | 상태                     |
| --------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 요청      | POST {BETA_API_ORIGIN}/beta/apply, JSON {email, name, introduction}, 4096바이트 이하, Content-Type: application/json | 미구현(BE #452 병합 전)  |
| 응답      | 200 {status:"received"}. 최초 신청, 재신청, 이미 처리된 신청 모두 같은 응답이다(신청 여부를 노출하지 않음)           | 미구현(BE #452 병합 전)  |
| 오류      | 404(스위치 OFF), 405, 403(Origin), 415, 413, 400, 500. 본문은 고정 {error:"요청을 처리할 수 없다"}                   | 미구현(BE #452 병합 전)  |
| 결과 조회 | 공개 조회 API는 두지 않는다. 결과는 승인 시 초대 메일로만 알린다                                                     | 확정(정책상 상태 비노출) |
| 개인정보  | email, name, introduction만 받는다. 키는 sha256(email)이다                                                           | 미구현(BE #452 병합 전)  |

FE 처리: 2xx는 "접수됨" 안내 하나로 처리하고, 4xx는 입력 오류 하나로 묶는다. 5xx·네트워크 오류·무응답: 자동 재전송 없음. 사용자가 직접 누를 때만 op당 재시도 1회. 이후 "결과를 확인할 수 없어요" + 문의 안내.

## 3. Owner 승인·초대 발송 (확정, 운영자 HTTP API 없음)

- 승인과 거절은 runbook에 따라 Owner가 수동으로 호출한다(DEC-136). 신청 상태는 pending → approved | rejected로만 바뀌며, 같은 결정이 두 번 와도 한 번만 적용된다(조건부 쓰기).
- 초대 발송은 승인 1건당 1회다. 상태는 pending_send → sent | send_unknown | send_failed이며, 자동 재발송은 하지 않는다.
- SES 발신 주소는 invite@notify.<도메인>이다(확정). 도메인 구매 전에는 발송이 막혀 있다.
- 초대 링크는 {APP_ORIGIN}/invite#t=<token>이다(fragment, 확정).

## 4. 초대 확인·수락

| 단계 | 요청                                                                                     | 응답                                                                                                                | 상태                                                                      |
| ---- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 확인 | POST {BETA_API_ORIGIN}/beta/invite, JSON {token}. 쿼리에 token이 있으면 400, GET이면 405 | 200 {valid:true\|false}                                                                                             | 미구현(BE #452 병합 전)                                                   |
| 수락 | POST {BETA_API_ORIGIN}/beta/invite/accept, JSON {token}. 쿼리에 token이 있으면 400       | 200 {status:"accepted"} + Set-Cookie: beta_signup_ticket; HttpOnly; Secure; SameSite=Lax; Path=/beta; Max-Age=86400 | 미구현. BE #452는 병합 전이다(BE 브랜치 271dd2b에서 수정됨, 기준 264c887) |

확정 규칙:

- 초대 토큰은 72시간 유효하고 1회만 원자적으로 소비된다. 소비된 토큰은 다시 성공시키지 않고(replay 금지), 소비된 토큰의 재발급·재활성화도 하지 않는다. 미소비 토큰을 Owner가 재발급해 이전 토큰을 교체하는 것은 허용된다.
- 확인·수락 두 경로 모두 쿼리에 token이 있으면 400으로 거부한다. 토큰은 본문으로만 받는다.
  - 상태(D-R02): 미구현인 것은 '쿼리 거부(400)'뿐이다. 수락 흐름 전체의 상태는 위 표가 정본이다.
  - 활성화 조건과 검증을 구분한다. 활성화 조건(BETA_PUBLIC_API 스위치 ON)은 Owner 승인 전이라 미확정이다. 쿼리 거부 동작의 검증은 아직 끝나지 않았다(NOT_RUN).
- 만료 판정은 tokenExpiresAt > :at + δ다(Owner 결정 2026-12-14). δ는 미확정이고 30초가 후보값이다. 안전 상한을 증명하기 전까지 Beta는 활성화하지 않는다.
- 수락 응답 상태별 FE 화면(2026-12-15 정합화, 기존 "4xx 전부 무효" 규칙을 대체한다):
  - 200 → signup (가입 진행)
  - 400 → invalid (무효 안내), 재시도 없음
  - 404 → "지금은 이용할 수 없습니다"
  - 403 → 일반 오류 + 문의 안내
  - 405·413·415 → 일반 오류
  - 500 → "나중에 다시 시도해 주세요", 자동 재전송 없음
  - 응답 본문의 오류 문구는 사용자에게 표시하지 않는다(FE 문구만 쓴다).
  - 이 매핑에 없는 네트워크 실패·무응답 처리는 미정이다(아래 §11 참고).
- 토큰과 응답의 결합: 응답에 요청을 echo하지 않는다. op별 응답 kind를 고정한다(확인은 valid, 수락은 status). FE는 요청 시점의 토큰 해시·요청 ID·op로 응답을 묶고, 맞지 않는 응답은 무시한다.
- FE 토큰 v1: fragment로 받아 sessionStorage로 옮긴다. op당 최초 요청 1회와 재시도 1회까지 허용한다. 확인이 성공해야 수락을 보낸다.
- FE 이전 상태(caa41c3): 재시도 후 4xx에서 already_accepted 복구 View를 보여줬다. 이 View는 '이미 수락됨' 구분 응답이 아니다. 위 상태별 매핑으로 대체한다(정합화 대상).

## 5. 가입·로그인·이용 자격

- D-2 영향(확정): FE는 reserveSignup과 getSignupState를 직접 호출하지 않는다. 초대 수락은 200 {status:"accepted"}와 HttpOnly 쿠키만 처리한다. FE는 쿠키를 읽거나 저장하지 않는다.

### 5.1 가입 상태 조회 (제안, 신규 엔드포인트 1개)

수락 응답이 유실됐거나 새로고침 뒤 FE가 처리 결과를 알 수 없을 때 서버의 정본 상태를 확인하는 경로다.

- 요청: POST {BETA_API_ORIGIN}/beta/signup/state. 본문은 없고 beta_signup_ticket 쿠키만 쓴다. 토큰은 보내지 않는다.
- 응답: 200 {action: "continue_signup" | "login" | "invalid"}. 기존 내부 함수 resolveSignupState를 감싼다.
  - 주의: 이 3개 action은 Foundation 5개 상태(§5.2)를 합친 형태다. 합치지 않는다는 Foundation 규칙과 충돌하므로 응답 형식은 재정의 대상이다(미정).
  - continue_signup: 유효한 티켓이고 가입 전이다. SHARED_IDENTITY_AUTH_URL로 이동한다.
  - login: 가입이 끝났다. 로그인으로 이동한다.
  - invalid: 쿠키가 없거나 만료됐거나 확인할 수 없다. "이미 수락됐을 수 있습니다. 로그인해 보시고, 안 되면 문의해 주세요" 안내를 보여준다.
- 쿠키를 받지 못한 경우(수락 응답 전체 유실)에는 Owner의 수동 티켓 복구(operator)만 가능하다. 이 동작이 확정된 계약이다.
- 안전: 쿠키를 가진 사람만 자기 상태를 본다. 계정 존재 여부는 노출하지 않는다. 오류는 invalid 하나로 처리한다.

### 5.2 Identity 연결 (미정, Identity 확인 필요)

- 가입 상태(확정, Foundation 정본 §3.11.6): getSignupState 값은 none, not_started, in_progress, completed, unknown 5개다. 서로 합치지 않는다.
  - none: 가입을 시작하지 않는다. not_started: 예약된 티켓으로 가입을 이어 간다. in_progress: 새 티켓을 발급하지 않는다. completed: accountId를 멱등으로 돌려준다. unknown: 가입을 허용하지 않는다.
  - 정본 표와 Owner 복구 규칙은 Foundation 문서를 따른다: https://github.com/ranikun-labs/harness-foundation-docs/blob/0c5e164/docs/contracts/backend-service-foundation/platform-v2-auth-contract.md
- 예약 순서(확정, Foundation 정본 §3.11.7): 초대 소비 성공 → reserveSignup 실행 → 예약 확정 뒤에만 티켓 쿠키 전달. reserveSignup이 실패하거나 응답이 유실돼도 초대를 되살리지 않는다.

- 이동 방식: continue_signup이면 FE가 SHARED_IDENTITY_AUTH_URL로 이동한다. 이때 티켓을 Identity에 넘기는 방법(쿠키를 서버끼리 교환할지, 일회용 handoff를 쓸지)이 미정이다.
- shared_signup: 계약은 확정됐다(Foundation 정본 §3.11, 병합됨). 구현은 미완료다(BE #452 병합 전).
- 가입 멱등성과 신청당 계정 1개(B-M03): 계약 항목으로는 정해졌지만 구현 검증은 미정이다.
- 세션 방식(cookie/token)과 자격 조회 API: 미정. 자격 조건은 계약 §3.10을 따른다(ACTIVE + devAiAccess=GRANTED).

## 6. OAuth 동의·연결 (MCP 클라이언트가 주체)

- 인가 서버 메타데이터: GET {OAUTH_ISSUER_ORIGIN}/.well-known/oauth-authorization-server. 보호 리소스 메타데이터: GET .../.well-known/oauth-protected-resource(resource는 MCP_SERVER_URL과 정확히 같다). 구현됨.
- GET /authorize: PKCE 필수이고 redirect_uri는 정확히 일치해야 한다(Claude 콜백, 루프백). 구현됨.
- 로그인·동의 화면(/interaction/*): 계약만 있다. 모듈은 #450에 있고 연결 PR에서 붙인다. 동의 거부와 오류는 OAuth 표준 오류로 Claude 콜백에 돌려준다. FE /connect가 직접 받지 않는다.
- POST /token: refresh는 매번 회전하고 유예(grace)가 없으며 절대 90일이다. 동의 기록이 없으면 발급하지 않는다(fail-closed). 구현됨.
- POST /revoke(RFC 7009): 토큰 1개만 폐기하고 동의는 바꾸지 않는다(확정). V0.1에서는 꺼진 상태(404)로 둔다.
- FE /connect 역할: MCP 서버 URL과 Claude 연결 방법을 안내한다. OAuth 흐름은 Claude가 진행한다.

## 7. 연결 상태·해제 (해제 흐름은 Owner 결정 반영, 경로 값은 미정)

> 상태: 해제 흐름은 'Lambda 해제 시작 → Core → Lambda 해제' 순서다(Owner 2026-12-14, 정본은 §7.2의 Foundation §10.2.b). 시작 경로와 해제 경로 값은 Foundation 계약 PR 확정 전까지 미정이며, 코드에서는 null 상수 두 개로 둔다. 실제 요청 형식·응답은 미정.

### 7.1 연결 상태 조회 (미정: Core 인증 경로 조사 중)

- 후보(미정): GET {OAUTH_ISSUER_ORIGIN}/connect/status, Identity 로그인 세션으로 인증한다. 경로와 인증 방식은 Core 경로 확정 전까지 후보다.
- 응답: {state: "not_connected" | "connected" | "disconnecting"}. "만료"는 not_connected에 포함한다.
- 첫 MCP 호출 확인: V0.1에서는 FE에 노출하지 않는다. E2E에서 서버 로그 지표로 확인한다.

### 7.2 연결 해제 (흐름 확정, 경로·Origin 값 미정)

- 'null로 두고 완료 진입을 막는 값'(RPL-464에서 확정): 해제 시작 경로(DISCONNECT_START_PATH), 해제 경로(DISCONNECT_COMPLETE_PATH), 논리적 폐기 확인 필드명(REVOCATION_FIELD), D-4 쿠키 도메인. 필드명이 정해지기 전에는 어떤 응답도 '완료'가 되지 않는다.

- 명시(Owner 결정, m2): §7.1 연결 상태 조회 결과만으로는 '완료'를 표시하지 않는다. 완료는 §7.2의 응답에서 논리적 폐기가 확인된 경우에만 표시한다.
- 명시(m2): 완료되지 않았으면(미완료·진행 중 포함) §10.2.b 재시작 경로(해제 시작 경로부터, 같은 disconnectKey)로 다시 시도한다. 조회 결과로 다른 경로를 타지 않는다.

- 흐름(확정, Foundation 정본 §10.2.b, 링크: https://github.com/ranikun-labs/harness-foundation-docs/blob/0c5e164/docs/contracts/backend-service-foundation/platform-v2-auth-contract.md): (1) 브라우저가 OAuth Lambda의 해제 시작 경로로 최상위 이동한다. Lambda가 해제 interaction을 만들고, 브라우저 결합 쿠키 `__Host-devai_bind`를 발급하거나 재사용해 bindingHash를 계산한다. (2) 브라우저가 Core에 해제 요청(bindingHash, interactionUid, clientId, disconnectKey)을 보낸다. Core가 Bearer 인증과 CSRF 검증 뒤 purpose = disconnect 1회용 Handoff를 기록한다. (3) 브라우저가 OAuth Lambda 해제 엔드포인트에 nonce와 interactionUid를 POST 본문으로 보낸다. Lambda가 bindingHash 조건으로 1회만 consume한 뒤 해제한다. 요청 본문의 accountId·clientId는 받지 않는다. 이 흐름의 시작 지점은 이 항목 하나다.
- 화면 상태(확정, Owner 결정): 진행 중 / 완료(논리적 폐기 확인 후에만) / 미완료(실패·타임아웃·응답 유실·결과 미확정). 마커 기록, 요청 성공, HTTP 200만으로는 완료로 표시하지 않는다.
- 재시도(확정): 같은 disconnectKey로 다시 시도하면 해제 시작 경로부터 다시 진행한다(새 interaction, 쿠키 재사용, 새 bindingHash, 새 Handoff). nonce는 재사용하지 않는다. 키 매핑으로 해제는 한 번만 확정된다.
- 근거: https://github.com/ranikun-labs/harness-foundation-docs/blob/0c5e164/docs/contracts/backend-service-foundation/platform-v2-auth-contract.md (§10.2.b, 계약 전문은 복사하지 않는다)
- 미정: Origin·경로 값, 쿠키 도메인(Foundation D-4, 실측 필요), 서버 간 인증(D-2). 아래 응답 코드는 Foundation 확정 전까지 제안이다.

- disconnectKey 생성·보관·재사용 규칙은 아래 확정 내용 그대로다.
- 확정(#100): disconnectKey는 FE가 첫 요청 전에 생성하고, 재시도할 때 같은 키를 쓴다. 키는 계정·client 범위에 묶인다. 같은 키의 최초 확정은 원자적으로 1회만 일어난다. 식별할 수 없으면 거부한다(fail-closed). 정상 재동의 뒤 생긴 새 Family는 보존한다.
- (미정: 계약 PR 확정 후 갱신) 응답(제안): 200 {state:"disconnected"}, 202 {state:"disconnecting"}(처리 중이며 상태 조회로 다시 확인), 400(키 없음·형식 오류), 401(세션 없음), 409(키 범위 불일치). FE는 202와 응답 유실 시 §7.1로 다시 확인한다.
- 활성화 차단 조건: Foundation #100(fcc0423) §10.2.a의 P1~P4 전부를 참조한다(내용은 복사하지 않는다). 하나라도 미해결이면 해제는 활성화하지 않는다.
  - P1: W_max 안전 상한 증명. 실측이나 timeout은 증명으로 인정하지 않는다.
  - P2: 절대 시계 오차, 콜드스타트·역행 검증.
  - P3: 키 매핑·해제 진입점, Family 논리적 폐기 완료 증명, 부분 실패 복구 증명.
  - P4: 마커 분기 원자성·단조성 실측.

## 8. 로그·토큰 비노출

- 구현: 초대 토큰·가입 티켓·nonce는 해시로만 저장한다. 토큰은 fragment나 JSON 본문으로만 받는다. 응답에 Cache-Control: no-store, Referrer-Policy: no-referrer를 붙인다. 오류 문구는 하나로 통일한다. MCP Lambda는 Authorization 헤더를 로그에 남기지 않는다.
- 연결 PR 필수(미확인): Lambda와 Function URL 플랫폼 로그에 요청 본문·쿼리·Authorization이 남지 않음을 실제 로그로 확인한다. /token과 /connect/disconnect 본문도 같은 기준이다. FE는 첫 문서에 Referrer-Policy를 붙인다.

## 9. E2E 수용 기준 (DEV, 실제 사용자)

1. /beta에서 신청하면 200 received를 받는다.
2. Owner가 runbook으로 승인하면 실제 SES 초대 메일이 도착한다.
3. 메일 링크로 들어가 확인(valid:true)한 뒤 수락하면 쿠키가 발급된다.
4. Identity에서 가입·로그인하면 이용 자격이 GRANTED가 된다.
5. Claude에 MCP URL을 추가하면 OAuth 동의 후 연결된다.
6. knowledge_resolve가 성공한다.
7. access 토큰이 만료된 뒤 refresh로 갱신하고, 다시 호출해 성공한다.
8. /connect에서 해제하면 이후 호출이 401이고, 같은 키로 재전송해도 결과가 바뀌지 않는다.
9. 같은 초대 토큰으로 다시 수락하면 실패하고, 로그에 토큰 원문이 없다.

필수 안전 검증 참조(Gate): 해제 부분 실패, 재동의 후 이전 disconnectKey 재전송, 응답 유실 복구는 Foundation #100(fcc0423) §10.2.a의 검증 Gate를 따른다. 이 문서에서 결과를 확정하지 않는다.

## 10. 남은 결정과 담당

| 항목                                                       | 담당                       | 상태               |
| ---------------------------------------------------------- | -------------------------- | ------------------ |
| 도메인 구매와 Origin 값                                    | Owner(구매) → Infra        | 미정               |
| 해제 진입점·인증 방식(§7.2)                                | Owner 2026-12-14 결정 반영 | 확정(경로 값 미정) |
| 해제 활성화 차단 조건 P1~P4(§7.2, Foundation #100 §10.2.a) | Identity, MCP Main, Infra  | 미정               |
| 가입 상태 조회 엔드포인트(§5.1)                            | MCP Main                   | 제안               |
| Identity URL, 티켓 전달 방식, 세션, 자격 조회              | Identity                   | 미정               |
| B-M03 가입 멱등성                                          | Identity, Owner(Jira 승인) | 미정               |
| δ, W_max 실측                                              | MCP Main(연결 PR)          | 미정               |
| 플랫폼 로그 마스킹 확인                                    | MCP Main, Infra            | 미확인             |

## 11. FE 소비자 절 (Design v2, 기준 FE HEAD caa41c3)

### 11.1 FE 상수와 Spec 이름 대응 (현재 값 전부 null, BETA_PUBLIC_API_ENABLED=false)

| FE 상수 (src/constants/beta-api.ts) | Spec 이름                                                           |
| ----------------------------------- | ------------------------------------------------------------------- |
| BETA_API_ORIGIN                     | BETA_API_ORIGIN                                                     |
| applyPath                           | /beta/apply                                                         |
| inviteCheckPath                     | /beta/invite                                                        |
| inviteAcceptPath                    | /beta/invite/accept                                                 |
| sharedIdentityAuthUrl               | SHARED_IDENTITY_AUTH_URL                                            |
| mcpServerUrl                        | MCP_SERVER_URL                                                      |
| oauthConsentPath                    | 사용 안 함(§6: 동의 화면은 OAuth 서버 소유) — 연결 PR에서 제거 후보 |
| oauthDisconnectPath                 | /connect/disconnect (§7.2 제안)                                     |
| (없음)                              | /beta/signup/state, /connect/status — 연결 PR에서 상수 추가         |

### 11.2 FE에 이미 구현된 규칙 (구현, API OFF)

- 초대 토큰 v1: fragment 수신 → sessionStorage 이동 → 주소창 제거. body {token}으로만 전송.
- 요청 상태 머신: op별 idle → inflight → done | retryable → retry_inflight → done | exhausted. 요청 전 기록 저장, 저장 실패 시 요청 생성 안 함(fail-closed).
- 확인이 valid로 끝난 경우에만 수락 요청 생성.
- 응답 결합: 요청 시점 토큰 해시·요청 ID·op와 일치하는 응답만 반영. op별 허용 kind 외 응답은 반영 전 거부.
- 수락 4xx는 §4의 상태별 매핑을 따른다(400 무효·404 이용 불가·403 일반 오류+문의·405/413/415 일반 오류). 500은 자동 재전송 없이 "나중에 다시 시도"만 안내한다.
- 네트워크·무응답 재시도 규칙은 미정이다. 기존 안(op당 재시도 1회)을 임시로 두되, 500 자동 재전송 금지와 충돌하므로 Owner 확인이 필요하다.
- caa41c3의 already_accepted 복구 View는 상태별 매핑으로 대체한다(정합화 대상).
- 새로고침 뒤 inflight는 자동 재시도·자동 성공 없이 "결과 확인 불가" 안내.

### 11.3 FE 검토 의견 (제안 항목 대상)

- §1 CORS·쿠키: 동의. 단 FE 현재 요청 빌더는 credentials 설정이 없다. 수락 응답의 Set-Cookie를 저장하려면 수락·§5.1 요청에 credentials:'include'가 필요하다 → API 연결 Slice FE 필수 AC.
- §5.1 가입 상태 조회: 동의. FE "결과 확인 불가" 상태의 복구 경로로 쓴다. 요청 사항:
  - 쿠키 전용 POST이므로 서버 Origin 검사(CSRF) 필수, 응답 Cache-Control: no-store.
  - 오류(4xx·5xx 포함)를 FE가 어떻게 다룰지 고정 필요. FE 제안: 4xx = invalid와 동일, 5xx·네트워크 = 1회 재시도 후 invalid 안내.
  - 쿠키 Path=/beta가 /beta/signup/state를 포함함을 확인.
- (§7 미정 상태 기준, 설계 확정 후 재검토) §7.1 연결 상태: 동의. FE는 disconnecting일 때 짧은 간격으로 최대 3회 다시 조회하고, 이후 "처리 중, 잠시 후 다시 확인" 안내로 멈춘다(무한 폴링 금지). Identity 세션 쿠키가 OAUTH_ISSUER_ORIGIN 요청에 실리는지 §5.2 결정에 의존.
- (§7 미정 상태 기준, 설계 확정 후 재검토) §7.2 해제: 응답 코드 집합에 동의. FE 요구:
  - disconnectKey는 새로고침 후 재시도에도 같은 키를 써야 하므로 sessionStorage에 계정·client 범위로 저장한다(FE 구현 예정, 미구현).
  - 409는 "다시 로그인 후 시도" 안내, 400은 FE 버그로 보고 일반 오류 안내, 401은 로그인 이동.
  - 202·응답 유실 → §7.1로 확인.
- §8: FE 첫 문서 Referrer-Policy는 현재 /invite 화면 마운트 시 meta 삽입뿐이다. index.html meta 또는 호스팅 응답 헤더로 첫 문서에 적용하는 작업이 FE 미완료 항목이다.

### 11.4 FE 남은 작업 (API 연결 Slice, 현재 범위 아님)

- 상수 값 주입, credentials 설정, §5.1·§7 클라이언트, disconnectKey 저장, 첫 문서 Referrer-Policy, 요청 객체 전체 로깅 금지.
- BETA_PUBLIC_API_ENABLED는 Owner 활성화 승인 전 false 유지.
