# Cloudflare Pages 빌드 설정 (공개 Intro 준비)

> **문서만 있다.** 이 PR은 Cloudflare 프로젝트를 만들거나 연결하지 않고 배포하지 않는다. 실제 연결과 배포는 Owner 승인 뒤 Infra가 한다(Owner Gate).
> 확정 Origin: FE `https://devai.ranikunlabs.com`, Beta API `https://api.devai.ranikunlabs.com`, MCP `https://mcp.devai.ranikunlabs.com/mcp`. OAuth issuer는 아직 없음(null). 호스팅 방식은 우선 구성안이다(Owner 위임, RPL-519).

## 1. 빌드 설정

| 항목                   | 값                               | 근거                                                                           |
| ---------------------- | -------------------------------- | ------------------------------------------------------------------------------ |
| Framework preset       | None(정적 SPA + prerender)       | Vite 단일 빌드                                                                 |
| Build command          | `pnpm build`                     | `package.json`의 `build` = client 빌드 + SSR 빌드 + prerender + prerender 검증 |
| Build output directory | `dist`                           | Vite 기본 `outDir`. prerender 결과(`dist/ko/index.html` 등)도 `dist/`에 쓴다   |
| Root directory         | 저장소 루트                      | 단일 패키지                                                                    |
| Node 버전              | `22.23.1`                        | `.nvmrc`·`.node-version`, `engines`는 `>=22.22.0 <23`                          |
| 패키지 매니저          | pnpm `11.15.1`                   | `packageManager`, CI와 같은 버전                                               |
| 설치 명령              | `pnpm install --frozen-lockfile` | CI(`pr-verify.yml`)와 같은 설치                                                |
| 브랜치                 | `main` (Production)              | 우선 구성안. 프리뷰 배포 범위는 Owner 결정                                     |

- 빌드 전 `pnpm verify`(format·lint·typecheck·test·build·leakage)는 PR 워크플로가 이미 돌린다. Pages 빌드는 그 뒤의 배포 단계다.

## 2. VITE_* 값 주입 위치

| 변수                       | 의미                |
| -------------------------- | ------------------- |
| `VITE_APP_ORIGIN`          | FE Origin           |
| `VITE_BETA_API_ORIGIN`     | Beta API Origin     |
| `VITE_OAUTH_ISSUER_ORIGIN` | OAuth Lambda Origin |
| `VITE_MCP_SERVER_URL`      | MCP 서버 URL        |

- 값은 **빌드 시점에 번들에 들어가고 공개된다.** Secret이나 토큰을 넣지 않는다.
- 주입 위치: Pages 프로젝트의 Build 환경 변수(Production·Preview 각각). 저장소의 `.env`나 PR 본문에는 값을 쓰지 않는다. `.env.example`에는 이름만 둔다(#6 PR 범위).
- 값이 비어 있으면 해당 기능은 null로 처리되어 호출되지 않는다(#6 설계). 지금은 기능 스위치가 OFF다.
- 확정 전 값(도메인)은 Infra 확인 뒤 넣는다. 확인되지 않은 도메인을 문서나 코드에 적지 않는다.

## 3. SPA fallback (`_redirects`) 필요 여부

- **필요하다.** `/beta`, `/connect`, `/invite`, `/login`, `/oauth/consent`는 prerender되지 않는 클라이언트 라우트다. 직접 접근 시 정적 파일이 없어 404가 난다.
- 후보 규칙(미적용, `public/_redirects` 후속 PR):

```text
/*    /index.html   200
```

- 확인 필요(NOT_RUN): 정적 파일(`/ko/index.html`, `/en/features/index.html`)이 이 fallback보다 우선 서빙되는지는 Cloudflare Pages 동작으로 배포 후 확인한다.
- fallback 규칙을 넣으면 없는 경로도 200이 된다. 공개 Intro 범위에서는 허용 가능하나, 제품 경로(`/app/*`)가 생기면 다시 검토한다.

## 4. 보안 헤더 (`_headers`) 후보 (미적용)

| 헤더                      | 후보 값                                      | 이유                                                                     |
| ------------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| `Referrer-Policy`         | `no-referrer` (첫 문서 전체, 최소 `/invite`) | 초대 링크 fragment가 Referer로 새지 않게 한다(통합 Spec §8)              |
| `X-Content-Type-Options`  | `nosniff`                                    | MIME 스니핑 방지                                                         |
| `Content-Security-Policy` | 미정                                         | 인라인 스타일·외부 주소 목록이 확정된 뒤 작성. 지금 값을 지어내지 않는다 |
| `Cache-Control`           | `/invite*` 응답에 `no-store` 검토            | 토큰이 든 화면의 캐시 방지(확인 필요)                                    |

- 헤더는 후속 PR에서 `public/_headers`로 추가한다. 이 PR에서는 파일을 만들지 않는다.
- `Referrer-Policy`는 HTML `meta` 태그로도 걸 수 있으나, 첫 문서는 응답 헤더가 더 확실하다(통합 Spec §11.3 미완료 항목).

## 5. 검증 상태

- 로컬 `pnpm build` 통과 여부와 산출물의 `VITE_*` 비밀값 검사는 PR 본문의 검증 표를 따른다.
- 실제 Cloudflare 연결, 배포, 도메인 설정은 **NOT_RUN**이다.
- 프리뷰 배포 여부와 Production 승인 절차는 Owner 결정이다.
