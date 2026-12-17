# Dev AI V0.1 공개 가입 — FE 최소 변경 목록 (설계 메모)

- 기준: `ranikun-labs/oh-my-ai-fe` `origin/dev` = `53c744c` (읽기 전용 조사, `git show origin/dev:<path>`)
- 작성일: 2026-12-17 / 상태: **제안**. 구현·검증·적용 아님. 서버 계약은 미확정이라 추정하지 않고 질문으로 둠.
- 경로 약기: `src/` 아래. 줄 번호는 53c744c 기준.

## 0. 결론 (먼저)

1. **새 화면(라우트)은 필요 없다.** 이메일 인증 대기·완료는 `/beta/signup` 안의 상태로, 이용 자격 없음·차단은 기존 `AuthStatusGuidance`에 종류 2개를 더해 해결한다. 이유: 가입 티켓 쿠키가 `Path=/beta`라 `/beta/*` 밖에 새 화면을 두면 쿠키 범위가 어긋난다(계약 spec §3 `Path=/beta`).
2. **켜기 전에 끝나야 할 선행 조건이 지금 0개 충족이다.** 처리방침은 초안(배너·필 3곳 + 게시 전 확인 항목 16개 중 8개 "게시 조건부"), 계정 삭제는 **화면 없음 + 운영자 메일(수동) 경로뿐이고 그 처리 검증은 미완료**.
3. **새 OFF 스위치 1개(`OPEN_SIGNUP_ENABLED=false`)** 만 추가한다. 기존 기능 플래그·null 상수는 건드리지 않는다. 그 결과 켜는 순서에는 기존 플래그(로그인 준비 등)도 필요하지만 이 제안은 그것을 바꾸지 않는다(§6 의존).
4. 가입 이메일을 **어디서 받는지(FE 입력 vs Identity 호스트)** 가 가장 큰 미확정이다. 현재 `SignupPage`는 비밀번호 칸 2개뿐이고 이메일을 받지 않는다(`pages/beta/SignupPage.tsx:11-15`).

## 1. 현재 상태 확인 사실 (증거)

| 항목 | 사실 | 근거 |
|---|---|---|
| 가입 화면 | 비밀번호 2칸만. 초대 수락 뒤 HttpOnly 쿠키 티켓 전제. 이메일·동의·연령 칸 없음 | `SignupPage.tsx:11-15, 52-56, 65-109` |
| 가입 제출 | `SIGNUP_SUBMIT_TARGET = null` → 요청 0건, "가입 준비 중" | `constants/beta-api.ts:101`, `SignupPage.tsx:117, 133-137` |
| 로그인 | 이메일+비밀번호, 제출 대상은 `LOGIN_AVAILABILITY==='available'`일 때만. 지금 `'preparing'` | `LoginPage.tsx:25`, `constants/availability.ts:22` |
| 상단 로그인 | 준비 중이면 비활성 버튼. 가입 링크는 없음 | `components/layout/BetaLayout.tsx:47-59` |
| 초대 | `/invite#t=` 확인·수락. 수락 뒤 `SHARED_IDENTITY_AUTH_URL`(null)로 이동 | `InvitePage.tsx:171, 264-272`, `lib/beta-api/index.ts:15` |
| 신청 | `/beta` 신청 폼(이메일·이름·사용 목적·동의·만 14세). 접수 OFF면 폼 미렌더 | `BetaApplyPage.tsx:23, 64-154, 208-227` |
| 신청 결과 | 항상 "확인 불가"(제출 결과 전달 경로 없음) | `BetaResultPage.tsx:16-20` |
| 이용 자격 안내 | `DEV_AI_NOT_GRANTED`, `approval_pending` 문구 있음. 차단·이메일 미인증 없음 | `components/beta/AuthStatusGuidance.tsx:5-6, 32-43` |
| 동의 실패 매핑 | 서버 코드 → `not_granted`/`approval_pending`/`server_busy`… 모르는 코드는 일반 오류로 떨어짐(안전) | `lib/beta-api/consent.ts:63-86`, `OAuthPages.tsx:254-272` |
| 라우트 | `/beta/signup`·`/login`·`/privacy`는 SPA 전용(프리렌더 아님). `docs/nav-map.md`에 `/privacy` 행 없음(문서 누락) | `AppRouter.tsx:31-36`, `docs/nav-map.md` |
| 내비 상수 | `navigation.ts`의 `BOTTOM_TABS`는 Starter 템플릿용이라 제품 화면과 무관. 실제 상단 메뉴는 `BetaLayout.tsx` | `constants/navigation.ts`, `routes.ts:63` |
| Origin 정책 | 요청은 승인 Origin(Beta API)만. "새 호스트는 추가하지 않는다" | `constants/beta-api.ts:91-93`, `lib/beta-api/disconnect-handoff.ts:73-75` |

## 2. 화면별 최소 변경 목록

구분: **필수**=스위치 ON 전 반드시 / **선택**=있으면 좋음 / **보류**=이번 범위 밖·계약 필요.
크기: S(≤반일, 파일 1-2) / M(1-2일, 상태·테스트 추가) / L(3일+ 또는 외부 합의 포함).

### 2.1 가입 진입점 (`/beta/signup`, 라우트, 내비)

| ID | 구분 | 현재 상태 | 필요한 변경 | 재사용할 기존 것 | 필요한 서버 계약 (미확정은 질문 번호) | 스위치 OFF일 때 | 위험 | 크기 |
|---|---|---|---|---|---|---|---|---|
| S-0 | 필수 | 공개 가입 스위치·선행 조건 상수 없음 | 새 파일 `constants/open-signup.ts`: `OPEN_SIGNUP_ENABLED=false`, `OPEN_SIGNUP_PRECONDITIONS={privacyPublished:false, accountDeletionVerified:false}`, `isOpenSignupLive()`. 테스트: ENABLED가 true면 두 조건도 true여야 함(미충족이면 빌드 실패) | `availability.ts`의 `FeatureAvailability` 패턴 | 없음 | 모든 공개 가입 UI 미렌더, 요청 0건 | 조건 값은 **자기 선언**이라 사람 체크리스트를 대체하지 못함(§4) | S |
| S-1 | 필수 | 가입 화면은 초대 전제(필 "초대받은 분", 문구 "초대 수락 뒤") `SignupPage.tsx:52-56` | `/beta/signup`에 **상태 기계** 추가(새 라우트 없음): `entry`(이메일+동의+만 14세) → `verify_pending`(메일 확인 안내·재전송) → `password`(기존 화면) → 로그인 안내. 상태 판정은 **서버 응답(쿠키 기반 state 조회)** 로만, URL·storage에는 아무것도 두지 않음. 스위치 ON 아니면 지금 화면 그대로 | `Input`, `PasswordInput`, `useGatedSubmit`(성공 phase 확장 필요), `JourneyStepper current=3`, `AuthStatusGuidance`, `BetaApplyPage`의 체크박스 패턴 `BetaApplyPage.tsx:103-143` | 이메일 접수 API, 인증 메일 재전송, 상태 조회(spec §5.1 제안 `POST /beta/signup/state` 확장?), 오류 형식 → Q1~Q8 | 지금과 동일(초대 전제 화면, 제출 대기) | **이메일 인증 링크 토큰을 FE가 읽으면 금지 조건 위반**(→ 2.2 참고). 중복 이메일 응답으로 계정 존재가 드러남(열거) | L |
| S-2 | 필수 | `SignupPage`가 Referrer 정책을 설정하지 않음(`InvitePage`만 `setReferrerPolicy('no-referrer')` `InvitePage.tsx:63`) | 가입 화면에도 `setReferrerPolicy('no-referrer')` 적용. 이메일은 POST 본문 `method="post"`로만. 이메일·상태를 로그/URL/storage에 쓰지 않는다는 테스트(storage 키 목록 snapshot) | `lib/referrer-policy` | 없음 | 해당 없음(기존 화면에 적용해도 무해) | 낮음 | S |
| S-3 | 필수 | 상단 메뉴에 가입 진입 없음 `BetaLayout.tsx:47-62` | `isOpenSignupLive()`일 때만 "가입" 링크(→ `BETA_ROUTE_PATHS.signup`) 노출. 기존 로그인 버튼 로직(`LOGIN_AVAILABILITY`)은 건드리지 않음 | `BETA_ROUTE_PATHS.signup`(`routes.ts:25`) | 없음 | 링크 미렌더(지금과 동일) | 로그인이 `'preparing'`인 채 가입만 열리면 가입 후 갈 곳 없음 → §6 의존 | S |
| S-4 | 선택 | `routes.ts:24` 주석 "초대받은 사용자의 가입 화면", `nav-map.md` 가입 행·`/privacy` 행 누락 | 주석·`docs/nav-map.md` 갱신(`/privacy` 행 추가). 경로 상수 자체는 **변경 없음** | — | 없음 | — | 없음 | S |
| S-5 | 보류 | `navigation.ts` `BOTTOM_TABS` | 변경 제안 없음(템플릿 상수, 제품과 무관) | — | — | — | — | — |

### 2.2 이메일 인증 (새 화면이 필요한가?)

**판단: 새 라우트 불필요. `/beta/signup`의 상태로 해결.** 근거와 대안:

| 안 | 내용 | 평가 |
|---|---|---|
| **A (추천)** | 인증 링크는 **서버(Identity/Core) 소유 주소**로 열려 서버가 검증하고, 결과는 HttpOnly 쿠키+`303`으로 `/beta/signup`(쿼리·fragment 없음)에 돌려보낸다. FE는 토큰을 보지 않고 state 조회만 한다 | 금지 조건(토큰 JS·URL·storage·로그 노출) 충족. 기존 초대 티켓 방식과 같은 모양. 서버 변경이 필요(Q3) |
| B (기각) | 인증 링크가 FE 화면(`/verify#t=…`)으로 열려 FE가 토큰을 읽어 서버에 전달 | `InvitePage`가 같은 패턴을 쓰지만(fragment→sessionStorage), 이번 금지 조건("티켓·토큰을 JS·URL·storage에 노출하지 않는다")에 어긋남. 새 라우트도 필요 |
| C | 인증 코드(6자리)를 사용자가 FE에 직접 입력 | 링크 토큰이 아니라 사용자 입력이라 금지 조건과는 충돌 없음. 단 서버가 코드 방식을 지원해야 하고 무차별 대입 방어가 필요(Q3) |

| ID | 구분 | 필요한 변경 | 위험 | 크기 |
|---|---|---|---|---|
| V-1 | 필수 | `verify_pending` 상태 문구: "메일을 보냈어요 / 24시간(미정) 안에 링크 / 안 오면 재전송 / 스팸함". `JourneyStepper`·`AuthStatusGuidance` 재사용. 재전송 버튼은 서버가 알려준 대기 시간 동안 비활성 | 재전송 연타·메일 폭탄. 서버 속도 제한 응답 형식 필요(Q5) | M |
| V-2 | 필수 | `verified` 직후 화면: state 조회가 "인증됨, 비밀번호 단계"를 돌려주면 기존 비밀번호 화면으로 전환(별도 "완료" 화면 없음, 가짜 성공 금지: 서버가 알려준 상태만 표시) | 새로고침·다른 기기에서 링크를 연 경우 쿠키 없음 → "이 브라우저에서 다시 시작" 안내 필요(Q4) | S |
| V-3 | 보류 | 별도 `/beta/verify` 라우트 | A안이 채택되면 불필요 | — |

### 2.3 이용 자격 없음·차단 안내 (새 화면이 필요한가?)

**판단: 새 화면 불필요. `AuthStatusGuidance` 종류 추가로 충분.** 이 컴포넌트는 `/beta/signup`·`/login`·`/oauth/consent`가 이미 같이 쓴다(`SignupPage.tsx:131-132`, `LoginPage.tsx:142-143`, `OAuthPages.tsx:255-267`).

| ID | 구분 | 현재 상태 | 필요한 변경 | 재사용 | 서버 계약 | 스위치 OFF | 위험 | 크기 |
|---|---|---|---|---|---|---|---|---|
| G-1 | 필수 | `AuthStatusKind`에 `email_not_verified`·`access_blocked` 없음 `AuthStatusGuidance.tsx:5-6` | 종류 2개 추가. 문구는 "현재 상태 / 다음 행동" 한 쌍 유지. 차단 사유는 화면에 쓰지 않고 문의 채널 안내만 | `COPY` 표, `PRIVACY_NOTICE.generalContactChannel` | 응답 코드(`EMAIL_NOT_VERIFIED`? `ACCESS_BLOCKED`?)와 HTTP 상태, 로그인 단계에서 구분해서 알려도 되는지 → Q6, Q7 | 새 종류는 쓰이지 않음. 기존 문구 불변 | 로그인에서 "미인증"을 구분하면 계정 존재가 드러남(열거). 차단 문구가 "신고/제재"로 읽히면 분쟁 | S |
| G-2 | 선택 | 모르는 서버 코드는 일반 오류 `consent.ts:83-86` | `CODE_MAP`에 새 코드 2개 매핑(→ `not_granted`와 별개로 `blocked`). 매핑 전에도 일반 오류로 안전하게 떨어짐 | `needsReentry` | 위와 동일 | 영향 없음 | 코드 이름 추정 금지 → 계약 확정 후에만 | S |
| G-3 | 보류 | `DEV_AI_NOT_GRANTED` 안내 `next`가 "문의로 이용 자격 확인 요청" | 공개 가입에서는 자동 부여라 이 상태가 **거의 안 나와야 정상**. 나오면 서버 오류/차단이므로 문구 재검토는 서버 응답 정의(Q6) 뒤에 | — | Q6 | — | — | — |

### 2.4 기존 화면 (`/login`, `/beta`, `/beta/result`, `/invite`)

| ID | 화면 | 구분 | 현재 상태 | 필요한 변경 | 재사용 | 서버 계약 | 스위치 OFF일 때 | 위험 | 크기 |
|---|---|---|---|---|---|---|---|---|---|
| L-1 | `/login` | 선택 | 안내 문구가 "계정 가입은 공용 계정 서비스에서" `LoginPage.tsx:59-61`, 가입 링크 없음 | ON일 때 하단 "계정이 없나요? 가입" 링크(`BETA_ROUTE_PATHS.signup`) | 기존 `Link`, 하단 패널 `LoginPage.tsx:156-168` | 없음 | 링크 미렌더 | 낮음 | S |
| L-2 | `/login` | 선택 | 제출 결과 phase는 `failed/expired/network` 3종뿐 `useGatedSubmit.ts:7` | 이메일 미인증 phase 추가 시 `SubmitOutcome` 확장 → `AuthStatusGuidance kind="email_not_verified"` | `useGatedSubmit` | Q6 | 영향 없음 | 열거 위험(G-1과 동일) | S |
| B-1 | `/beta` | 보류 | Private Beta 신청 화면. Owner 결정: **Private Beta 제한·문구 유지** | **변경 없음.** (ON일 때 "초대 없이 바로 가입" 링크 한 줄만 선택 추가 가능) | — | — | 지금과 동일 | "Private Beta"와 "공개 가입" 문구가 공존하는 의미는 Owner가 정해야 함(Q12) | — |
| R-1 | `/beta/result` | 보류 | "승인되면 초대 링크" 흐름 설명. 신청 경로 전용 | **변경 없음** | — | — | — | — | — |
| I-1 | `/invite` | 선택 | "이미 가입하셨나요? 초대 없이 로그인" 하단 패널 `InvitePage.tsx:278-286` | ON일 때 "초대가 없으신가요? 가입" 링크 한 줄. 초대 로직(토큰 처리)은 건드리지 않음 | 하단 패널 | 없음 | 링크 미렌더 | 낮음 | S |
| I-2 | `/invite` | 보류 | 수락 뒤 `SHARED_IDENTITY_AUTH_URL`로 이동 `InvitePage.tsx:171` | 공개 가입과 초대 가입이 같은 Shared Signup으로 합쳐지는지 서버 확정 뒤 | — | Q1, Q2 | — | — | — |

### 2.5 개인정보처리방침·계정 삭제 (선행 조건)

#### 현재 사실

| 항목 | 사실 | 근거 |
|---|---|---|
| 처리방침 상태 | **초안**. 배너 "초안 — 확정 전 정책이 아니에요", 필 "초안" | `PrivacyPolicyPage.tsx:42-46` |
| 초안 표시가 더 있는 곳 | 하단 링크 "개인정보 처리방침(초안)", 신청 화면 링크 "(초안) 보기" | `BetaLayout.tsx:71`, `BetaApplyPage.tsx:159` |
| 게시 전 확인 목록 | 16개 중 **게시 조건부 8**, 확인 필요 5, 구현 전 1(10일 이내 결과 통지), 목적 확인 필요 1, 미실시 1(**법무 검토**), 게시일 확정 1(시행일) | `constants/privacy-open-items.ts:11-99` |
| 처리방침 범위 | **베타 신청 정보**(이메일·이름·소개·연령) 중심. 가입 후 계정 정보는 "기존 Identity 정책을 따라요" 한 줄 `PublicNotice`/`PrivacyPolicyPage.tsx:113-114`, `public-notice.ts:33` | 공개 가입의 수집 항목(이메일 인증·비밀번호 처리·인증 메일 발송 위탁)은 **문서에 없음** |
| 위탁·국외 | SES 수신 주소 등록 문구는 있으나 "계약 주체 확인 필요", 저장 리전·국외 이전 "확인 필요" | `privacy-open-items.ts:14-16, 65-73` |
| 계정 삭제 화면 | **없음**. FE 어디에도 "계정 삭제·탈퇴" 화면·API 호출이 없다(검색: `탈퇴|계정 삭제|삭제 요청`은 고지 문구·상수에만 존재) | `PublicNotice.tsx:61-64`, `PrivacyPolicyPage.tsx:105-106, 132` |
| 계정 삭제 경로(현재) | **운영자 이메일 수동 요청** `support@ranikunlabs.com`. "수신 검증 완료(2026-12-15)"는 *메일 도착*만 의미하고, **삭제 처리 자체의 검증은 "RPL-525 A 검증 후"로 미완료** | `public-notice.ts:43-44`, `privacy-open-items.ts:50-53` |
| 가입 후 계정 삭제 범위 | 처리방침은 "탈퇴하면 SES 등록 삭제할 예정(운영 절차 준비 중)"만 말함. 계정·Identity 데이터 삭제 범위는 미기재 | `PrivacyPolicyPage.tsx:121-123` |
| "연결 해제"와의 관계 | `/connect#disconnect`는 **OAuth 권한 폐기**이지 계정 삭제가 아니다. 그리고 지금 동작하지 않음: `DISCONNECT_FLOW_ENABLED=false`, `WAKE_FLOW_ENABLED=false`, `OAUTH_HOST/START/CONSUME/ORIGIN/CLIENT_ID=null`, 버튼은 "연결 해제 · 준비 중" 비활성 | `lib/beta-api/disconnect-handoff.ts:11-23`, `wake.ts:14`, `DisconnectStartAction.tsx:29-37`, `ConnectPage.tsx:183-204` |

→ **"개인정보처리방침 및 계정 삭제 경로 검증 전 공개 가입 활성화 금지"는 현재 둘 다 미충족.** 연결 해제는 삭제 경로 검증의 대체물이 아니다.

#### 활성화 선행 조건 (FE 변경이 아니라 증거 체크리스트)

| # | 조건 | 현재 | 증거로 인정할 것(제안) | 담당(추정) |
|---|---|---|---|---|
| P-1 | 처리방침 확정본 게시(초안 표시 3곳 제거) | 초안 | Owner 승인 기록 + 법무/법령 원문 확인(현재 "미실시") + 시행일 | Owner·법무 |
| P-2 | 처리방침이 공개 가입 수집 항목을 포함 | 신청 정보만 | 가입 시 수집(이메일·인증 상태·비밀번호 처리 주체)·보관·위탁(인증 메일 발송)·국외 이전 반영 | Owner·Identity |
| P-3 | 게시 조건부 8건 + 구현 전 1건 해소 | 미해소 | `privacy-open-items.ts` 각 항목 상태 갱신 근거(BE #475 병합, 10일 통지 절차 등) | MCP Main·BE |
| P-4 | 계정 삭제 경로 End-to-End 검증 | 메일 도착만 검증 | 테스트 계정으로 요청 → 운영자 처리 → **Identity 계정·이메일 인증 기록·SES 등록까지 삭제 확인** → 30일 SLA 문구와 일치(RPL-525 A) | Owner·Identity |
| P-5 | 가입 후 사용자가 삭제 요청 방법을 화면에서 찾을 수 있음 | 고지·처리방침에만 | 처리방침 "삭제 요청" 항목이 계정 삭제 범위를 명시 + 가입 완료 화면·`/connect`에서 링크 | FE(PR-6) |
| P-6 | (선택) 셀프 서비스 삭제 | 없음 | Identity에 삭제 API가 생기면 별도 화면 | 보류 |

| ID | 구분 | 필요한 FE 변경 | 재사용 | 스위치 OFF일 때 | 위험 | 크기 |
|---|---|---|---|---|---|---|
| PV-1 | 필수 | 처리방침에 **"가입·계정" 섹션**과 **"계정 삭제 요청"** 항목 추가(수집 항목·위탁·보관·삭제 범위). 문구 내용은 Owner/Identity가 확정한 것만. 초안 표시 제거는 **같은 PR이 아니라** 활성화 PR(PR-7)에서 | `DRAFT_SECTIONS` 표, `PRIVACY_NOTICE` 상수, `<dl className="beta-kv">` | 처리방침이 지금처럼 초안으로 남음 | 확정 전 문구를 공개 본문에 쓰면 허위 고지가 됨 → "확정된 것만" 원칙(`privacy-open-items.ts:2`) 유지 | M |
| PV-2 | 필수 | 초안 표시 3곳을 **단일 상수** `PRIVACY_POLICY_STATUS: 'draft'\|'published'`로 묶어 한 곳에서 제어(+ 테스트: `OPEN_SIGNUP_ENABLED`이면 `'published'`) | `constants/open-signup.ts`(S-0) | 변화 없음(`'draft'`) | 상수만 바꿔 게시처럼 보이게 하는 우회 가능 → 체크리스트 증거가 진짜 게이트 | S |
| PV-3 | 필수 | 가입 화면의 동의 체크박스 문구를 **공개 가입용으로 새로 작성**. 기존 `CONSENT_TEXT`는 "신청 검토·초대 안내·거절·미가입 신청 90일 보관"으로 가입 계정과 맞지 않음 `public-notice.ts:26` | `BetaApplyPage` 체크박스 패턴, `AGE_CONFIRM_TEXT` | 미렌더 | 동의 문구 법적 적합성은 FE가 판단 불가(Q10) | M |
| PV-4 | 선택 | 가입 완료·로그인 화면에 "계정 삭제 요청" 링크(→ `/privacy` 해당 항목) | `Link` | 미렌더 | 낮음 | S |
| PV-5 | 보류 | 계정 삭제 셀프서비스 화면/API | — | — | Identity 계약 필요(Q11) | L |
| PV-6 | 보류 | `/connect` 연결 해제 섹션 변경 | **보호 파일**(`DisconnectStartAction`, `DisconnectReturnPage`, `disconnect-handoff.ts`, `wake.ts`, `useServerWait.ts`) 변경 제안 없음. `ConnectPage.tsx` 문구도 건드리지 않음 | — | — | — |

### 2.6 상수 (`beta-api.ts`, `routes.ts`, 내비)

| ID | 구분 | 파일 | 변경 | 비고 |
|---|---|---|---|---|
| K-1 | 필수 | `constants/open-signup.ts`(신규) | 스위치·선행 조건·`isOpenSignupLive()` | 기존 플래그 값은 그대로(제안 금지 대상) |
| K-2 | 필수(계약 후) | `constants/beta-api.ts` | **새** null 상수만 추가: `OPEN_SIGNUP_START_PATH`, `OPEN_SIGNUP_STATE_PATH`, `OPEN_SIGNUP_RESEND_PATH` 등. 이미 있는 `SIGNUP_SUBMIT_TARGET`(`:101`)은 **값 변경 없음**. 경로·호스트는 Q1 확정 전엔 null | null이면 요청 0건 (기존 방식과 동일) |
| K-3 | 필수(계약 후) | `lib/beta-api/client.ts` | 새 메서드 `startOpenSignup`, `getSignupState`, `resendVerification`. 기존 `post()` 안전장치(`credentials:'include'`, `cache:'no-store'`, `referrerPolicy:'no-referrer'`, `redirect:'error'` `client.ts:53-60`) 재사용. **호스트가 Beta API Origin이 아니면 Origin 정책 변경이 필요**(Q2) | 응답 본문의 문구는 화면에 쓰지 않는 기존 원칙 유지 |
| K-4 | 선택 | `constants/availability.ts` | `DEV_AI_AVAILABILITY_ROWS`에 "공개 가입" 행(`OPEN_SIGNUP_ENABLED`로 파생). 기존 `'가입·로그인'` 행(`:67-71`)은 건드리지 않음 | 상태 표 일관성 |
| K-5 | 변경 없음 | `constants/routes.ts` | 경로 상수 변경 없음 (S-4 주석만) | |
| K-6 | 변경 없음 | `constants/navigation.ts` | 변경 없음 | |

## 3. 가입 흐름 (제안, 계약 확정 전 가설)

```
/beta/signup (스위치 ON)
 ① entry:    이메일 + 개인정보 동의 + 만 14세 확인 → [서버: 접수·인증 메일 발송]   ← Q1
 ② verify_pending: "메일 확인" (재전송) ← 서버 state 조회로 복원 (새로고침 안전)    ← Q3, Q4, Q5
 ③ (인증 링크는 서버 주소 → 서버가 쿠키 설정 + 303 → /beta/signup, FE는 토큰 안 봄)
 ④ password: 기존 비밀번호 2칸 (티켓은 HttpOnly 쿠키, FE는 읽지 않음)               ← Q1
 ⑤ 가입 완료 → 로그인 화면(최초 동의 확정 시 자격 자동 부여는 서버)                  ← Q6, Q9
```

금지 사항 준수: 이메일 인증 토큰·가입 티켓은 FE 코드·URL·storage·로그에 두지 않는다. FE가 가진 정보는 사용자가 입력한 이메일(POST 본문만)과 서버가 알려준 **상태 이름**뿐이다.

## 4. 한계와 위험 (숨은 비용)

| 위험 | 내용 | 완화 |
|---|---|---|
| 자기 선언 게이트 | `OPEN_SIGNUP_PRECONDITIONS`는 코드 상수라 사람이 true로 바꾸면 통과 | 활성화 PR(PR-7)은 Owner 승인 + 증거 링크(P-1~P-5) 필수. 코드 게이트는 실수 방지용일 뿐 |
| 계정 열거 | 가입·로그인에서 "이미 있음/미인증"을 구분해 보여주면 계정 존재가 드러남. 기존 신청 화면은 이를 피하려 실패 문구를 하나로 통일 `applyResult.ts:1-2` | 가입 접수는 항상 같은 응답 문구("메일을 보냈어요(해당 시)") — 서버 계약 필요(Q5) |
| 메일 남용 | 공개 가입은 인증 메일 폭탄·SES 평판 위험(기존은 운영자 승인 뒤에만 발송) | 서버 속도 제한·봇 방어(CAPTCHA 여부는 Owner 결정, Q5) |
| "Private Beta" 문구 충돌 | 홈·신청·고지가 "무료 Private Beta / 승인된 경우에만"이라 말함(`PublicNotice.tsx:68`) — 공개 가입을 켜면 사실과 달라질 수 있음 | Owner 결정 "문구 유지"를 따르되 ON 시 문구 의미 확인(Q12) |
| 스위치 의존 | 로그인(`LOGIN_AVAILABILITY`)·API(`BETA_PUBLIC_API_ENABLED`)가 꺼진 채 가입만 켜면 막다른 길 | §6 의존 목록 |
| 서버 미확정 | 계약 Identity API 미확정 → FE 구현(PR-3·4)은 계약 확정 전 착수 불가 | PR 순서에서 계약 무관 PR을 앞에 둠 |

## 5. 추천 PR 분할 순서

원칙: PR 1개 = 목적 1개, 같은 공유 파일 동시 수정 PR 1개, 동시 열린 PR ≤3, stacked 금지. 모든 PR은 스위치 OFF에서 **화면·요청이 지금과 동일**해야 한다(테스트로 고정).

| 순서 | PR | 내용 | 계약 의존 | 크기 | 건드리는 파일(요약) |
|---|---|---|---|---|---|
| 1 | **PR-1 스위치·게이트** | S-0, PV-2(상태 상수), K-1, S-4(문서) | 없음 | S | `constants/open-signup.ts`(신규), 테스트, `routes.ts` 주석, `docs/nav-map.md` |
| 1 | **PR-2 안내 종류 추가** | G-1(+선택 G-2) | 코드 이름은 **계약 후**. 문구만 먼저 가능 | S | `AuthStatusGuidance.tsx`(+test) |
| 1 | **PR-6 처리방침 내용** (병렬 가능) | PV-1, PV-3 초안 문구, P-1~P-5 체크리스트 문서화 | Owner·Identity 입력 필요, FE는 반영만 | M | `PrivacyPolicyPage.tsx`, `public-notice.ts`, `privacy-open-items.ts` |
| 2 | **PR-3 API 클라이언트** | K-2, K-3 | **Q1~Q8 확정 후** | M | `beta-api.ts`, `client.ts`(+test). 호스트가 다르면 Origin 정책 PR 선행 |
| 3 | **PR-4 가입 화면 상태 기계** | S-1, S-2, V-1, V-2, PV-3 연결 | PR-3, PR-2 병합 후 | L | `SignupPage.tsx`(+test) |
| 4 | **PR-5 진입 링크** | S-3, L-1, L-2, I-1, PV-4, K-4 | PR-1 병합 후(스위치 필요). 계약 무관이라 PR-4와 병렬 가능 | S | `BetaLayout.tsx`, `LoginPage.tsx`, `InvitePage.tsx`, `availability.ts` |
| — | **PR-7 활성화(이 제안 범위 밖)** | 스위치 ON, 처리방침 초안 표시 제거, 환경변수·기존 플래그 값 | P-1~P-5 증거 + Owner 승인 + 보호 대상 규칙 확인 | S | Owner 별도 결정. **FE 최소 변경 목록에 포함하지 않음** |

- 첫 라운드(동시 3개): PR-1, PR-2, PR-6. 계약이 오면 PR-3 → PR-4. PR-5는 PR-1 뒤 아무 때나.
- PR-4와 PR-5는 서로 다른 파일이라 병렬 가능, 단 `AuthStatusGuidance`는 PR-2 병합 뒤.
- 각 PR은 변경 후 `npm test` 등을 **Writer가 1회** 실행(이 메모는 테스트를 실행하지 않았음).

## 6. 켜기 전 기존 플래그 의존 (변경 제안 아님, 인지용)

현재 값이 모두 OFF/null이라 공개 가입을 실제로 쓰려면 별도 승인된 작업에서 다음이 필요하다. 이 제안은 이 값들을 바꾸지 않는다.

- `BETA_PUBLIC_API_ENABLED=false` (`beta-api.ts:7`) → 신청·초대·(새) 가입 호출이 모두 null Origin
- `LOGIN_AVAILABILITY`, `OAUTH_AVAILABILITY='preparing'` (`availability.ts:22, 25`) → 로그인 제출 대기, 상단 로그인 비활성
- `SHARED_IDENTITY_AUTH_URL=null` (`beta-api.ts:31`), `SIGNUP_SUBMIT_TARGET=null` (`:101`), `CONSENT_*=null` (`:105-110`)
- `DISCONNECT_FLOW_ENABLED`, `WAKE_FLOW_ENABLED=false` 및 연결 해제 상수 null → 연결 해제 비활성(계정 삭제와 별개)

## 7. Identity·OAuth·MCP Main에 물어야 할 질문 (추정 금지)

| # | 대상 | 질문 | 왜 필요한가 |
|---|---|---|---|
| Q1 | Identity | "기존 Shared Signup 재사용"의 정확한 범위는? 이메일을 **누가 받는가**(FE 폼 vs Identity 호스트 화면)? 공개 가입이 쓰는 API 경로·메서드·요청/응답 본문은? 초대 가입(`beta_signup_ticket`)과 같은 티켓 모델을 쓰는가, 공개 가입의 티켓은 누가 어떤 조건으로 발급하는가? | 현재 FE는 비밀번호만 보냄(`SignupPage.tsx:11-15`). S-1 구조가 여기서 갈림 |
| Q2 | Identity·MCP Main | 가입·인증 API의 **호스트**가 Beta API Origin(`api.devai.ranikunlabs.com`)과 같은가? 다르면 승인 Origin 정책(`disconnect-handoff.ts:73-75` "새 호스트 추가 안 함")을 어떻게 바꾸는가? 쿠키 `SameSite`·`Path`·도메인 범위(현재 `Path=/beta`)가 `/beta/signup`에 닿는가? | 호스트가 다르면 CORS·쿠키·Origin 상수 변경이 필요 |
| Q3 | Identity | 이메일 인증 방식은 링크인가 코드인가? 링크면 **서버 주소에서 검증 후 쿠키+303(권장 A안)** 이 가능한가? 인증 유효시간(문구에 쓸 값)? 인증 링크를 다른 기기·브라우저에서 열면 어떻게 되는가? | V-1/V-2 문구와 구조, 토큰 비노출 조건 |
| Q4 | Identity | 인증 대기 상태를 FE가 복원할 **state 조회 API**가 있는가(spec §5.1 `POST /beta/signup/state`는 `continue_signup/login/invalid` 3값이고 이메일 인증 상태가 없음)? 필요한 값 집합은? | 새로고침·재방문 복원 |
| Q5 | Identity·MCP Main | 인증 메일 **재전송** API, 속도 제한 정책, 429 응답과 `Retry-After` 형식, 이미 가입된 이메일일 때 응답(열거 방지를 위해 동일 응답인가), 봇 방어(CAPTCHA 여부) | V-1, 계정 열거·메일 남용 |
| Q6 | Identity | **이용 자격 판정 응답**: "최초 동의 확정 시 자동 부여"의 *최초 동의*는 (a) 가입 화면의 개인정보 동의, (b) OAuth 동의 화면(`/oauth/consent`) 허용, (c) 약관 동의 중 무엇인가? 자격 값(`devAiAccess=GRANTED`, spec §3.10)은 어느 응답에 실리는가? `DEV_AI_NOT_GRANTED`·`APPROVAL_PENDING`은 공개 가입에서도 남는가? 새 코드(차단·이메일 미인증)의 **정확한 이름·HTTP 상태** | G-1, G-2, 동의 화면 매핑 |
| Q7 | Identity | 로그인 시 "이메일 미인증"·"차단"을 일반 실패와 구분해 알려줘도 되는가(열거 위험 수용 여부)? 차단 해제·이의 제기 경로(문의 메일만?) | L-2, 안내 문구 |
| Q8 | Identity·MCP Main | **오류 형식**: 공통 오류 본문 스키마(코드 필드 이름, 사용자에게 보여도 되는 필드), 4xx/5xx 구분, 서버 준비 중(503)과 재시도 정책 | `useGatedSubmit`의 phase 매핑(`failed/expired/network`) 확장 |
| Q9 | Identity | 가입 완료 직후 상태: 세션(쿠키/토큰) 발급 여부, 로그인 화면으로 보내면 되는가, 완료를 알리는 응답 값 | 가입 완료 화면(가짜 성공 금지 원칙) |
| Q10 | Owner·법무 | 공개 가입 동의 문구(개인정보 수집·이용, 만 14세 자기확인 유지 여부), 이메일 인증용 메일 발송 위탁(SES 등)·국외 이전·보관 기간, 가입 후 계정 정보의 처리방침(현재 "기존 Identity 정책" 한 줄) | PV-1, PV-3, P-1~P-3 |
| Q11 | Identity·Owner | **계정 삭제 경로**: 운영자 수동 처리(RPL-525 A)가 삭제하는 범위(Identity 계정, 인증 기록, SES 등록, OAuth grant), 처리 기한 30일 SLA 검증 방법, 셀프서비스 삭제 API 계획 유무·시점 | P-4, PV-5 |
| Q12 | Owner | 공개 가입 ON일 때 "무료 Private Beta"·"승인된 경우에만 초대" 문구를 그대로 두는 의미(공개 가입자도 Private Beta 사용자인가, 제한은 무엇인가) | B-1, 고지 사실성 |
| Q13 | MCP Main | 초대 가입 경로와 공개 가입 경로가 **동시에** 열리는가(초대가 있으면 이메일 인증을 건너뛰는가)? 기존 `/invite` 수락 후 이동(`SHARED_IDENTITY_AUTH_URL`)은 그대로인가 | I-2 |

## 8. UNKNOWN (이 조사로 확인하지 못한 것)

- 서버·Identity 쪽 **모든 계약**(Q1~Q9, Q13). 현재 `docs/contracts/dev-ai-v0.1-integration-spec.md`에는 공개 가입·이메일 인증이 없다(§5.1 가입 상태 조회는 "제안").
- 계정 삭제 **운영 처리의 실제 동작**: 메일 수신만 검증됨(`public-notice.ts:43`). 처리 결과·삭제 범위·SLA 충족 여부는 FE 저장소에서 확인할 수 없음(RPL-525 A 상태는 Jira를 읽지 않아 미확인).
- BE #475·#452의 현재 병합 상태(처리방침 게시 조건에 연결). FE 저장소 기록은 "Source Merge 미완료"(`privacy-open-items.ts:24`)이나 작성 시점 이후 변경 여부 미확인.
- 처리방침 법령 적합성(법무 검토 "미실시", 법령 원문 미확인).
- 이메일 인증 링크 유효시간·메일 문구·발신 주소(현재 발신 주소는 초대 메일용 `invite@notify.ranikunlabs.com` `PrivacyPolicyPage.tsx:22`).
- 위 변경이 기존 테스트에 미치는 영향(테스트 실행 안 함). `BetaLayout.*.test`, `PrivacyPolicyPage.test`, `beta-api.test`, `auth-screens.test`가 영향권으로 추정되나 확인하지 않음.
- 이 메모는 로컬 clone의 `origin/dev`(53c744c) 기준이며 이후 병합분은 반영하지 않음.
