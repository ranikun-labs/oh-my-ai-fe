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
- 현재 값(`X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`)은 그대로 둔다. CSP는 아직 정하지 않았다.
- 헤더가 실제 응답에 붙는지는 배포 후 응답으로만 확인한다(아래 5장 배포 완료 조건). 이 PR의 로컬 확인은 `wrangler dev --local` 응답 기준이다.
- Worker 코드를 추가하면 Worker 응답에는 `_headers`가 적용되지 않으므로 헤더를 Worker에서 따로 붙이고 다시 확인한다.

## 4. 빌드와 배포 절차

- 빌드: `pnpm build`(client, SSR, prerender, prerender 검증). 출력은 `dist/`.
- 빌드 시 `VITE_*`는 비워 둔다. Beta, OAuth, MCP 기능은 OFF다. 값은 번들에 공개되므로 Secret을 넣지 않는다.
- Production 브랜치: `main`. Preview 배포는 OFF다.
- 배포 명령: Owner 승인 뒤 `pnpm dlx wrangler@4.173.1 deploy`. 사전 확인은 `pnpm dlx wrangler@4.173.1 deploy --dry-run`(인증 없이 설정만 확인).
- devDependency로 wrangler를 추가하지 않는다. 운영 CD를 도입할 때 고정한다(esbuild·workerd 빌드 스크립트 허용 결정이 먼저 필요).
- Node 22.23.1, pnpm 11.15.1은 `.nvmrc`·`.node-version`·`packageManager`·CI와 이미 일치한다(변경 없음).
- 배포 자동화는 이 저장소에 없다. Owner 승인 뒤 별도 PR로 추가한다.

## 5. 검증 상태

- 로컬 빌드와 `pnpm verify`: 이 PR에서 실행.
- `wrangler deploy --dry-run`(4.173.1): 성공. dist 12개 파일 읽음, binding 없음, 인증 불필요.
- 로컬 `wrangler dev --local`: `/`, `/beta`(신청 화면), `/oauth/disconnect`, `/no-such-path` → 200. `/connect` → 307(`/connect/`, `html_handling` 기본 동작). `/beta`는 `/beta/`로 가지 않고 200이다. 모든 경로에 보안 헤더 4개 확인.
- 위험(알려진 한계): 존재하지 않는 `/assets/*.js`도 SPA shell(200 HTML)을 받는다. 배포 직후 버전 불일치 때 JS 요청이 HTML로 응답될 수 있다. `not_found_handling` 옵션의 범위라서 이번 PR에서는 막지 않았다. 배포 후 확인 항목으로 둔다.
- 실제 배포, 도메인 연결, 프리뷰, 실배포 헤더 확인: NOT_RUN(Owner Gate).

## 6. Git 연동과 공개 범위 (Owner·Infra 확인)

- 이 저장소에는 배포 자동화가 없다. 아래는 대시보드(Infra 담당)에서 확인할 항목이다.
- workers.dev 공개: OFF(`wrangler.jsonc`의 `workers_dev: false`와 대시보드 설정이 같아야 한다).
- Preview URL: OFF(`preview_urls: false`).
- Non-production branch 자동 배포: 끄는 것을 권장한다. 켜면 PR 브랜치가 공개 주소로 배포될 수 있다.
- Production 자동 배포(`main` 푸시 시 배포): Owner Gate다. 승인 전에는 켜지 않는다.

## 7. 배포 전 민감정보 검사 (실제 dist 기준)

CI의 Leakage 검사 PASS는 Secret 검사 완료가 아니다. 배포 전에 실제 `dist/`에서 따로 확인한다.

```bash
# 키·토큰 형식 검색(결과가 0건이어야 한다)
grep -rInE 'BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY|AKIA[0-9A-Z]{16}|sk_(live|test)_|ghp_[A-Za-z0-9]{20,}|client_secret|Bearer ' dist || echo "no match"
# 번들에 든 https 주소 목록. 승인 목록(FE·Beta API·MCP 공개 주소) 밖의 호스트가 있으면 중단한다
grep -rhoE 'https?://[^"'"'"' )<>]+' dist | sort -u
```

- `password`는 로그인 화면 라벨에 있으므로 자동 판정하지 않는다. 사람이 확인한다.
- 검사 결과 줄과 명령은 배포 기록(8장)에 남긴다. 결과 원문에 토큰을 옮기지 않는다.

## 8. 배포 기록과 복구

배포마다 아래를 기록한다.

- Git SHA(배포한 커밋 전체 SHA).
- `dist` 해시: `find dist -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum`.
- Workers Version ID(`wrangler deploy` 출력에 나온 값).
- 배포 시각과 승인자.

복구(rollback):

- 이전 버전이 있으면 그 Version ID로 되돌린다. 되돌리는 명령과 동작은 배포 전에 Infra가 실제 CLI에서 확인한다(NOT_RUN).
- 최초 배포는 되돌릴 이전 버전이 없다. 이때 공개를 멈추는 방법을 미리 적는다. workers.dev 비활성화(`workers_dev: false`), Preview 비활성화, 연결된 route·custom domain이 있으면 해제. 방법은 Infra가 대시보드에서 확인한다(NOT_RUN).

## 9. 배포 후 Smoke Test

배포 후 실제 운영 주소에서 아래를 확인해야 배포 완료로 본다. 모두 NOT_RUN 상태다.

- 대상 경로: `/`, `/beta`(신청 화면), `/connect`, `/login`, `/invite`, `/oauth/consent`, `/oauth/disconnect`.
  - 직접 접근과 새로고침이 200(SPA shell)으로 열리는지 확인한다.
  - trailing slash 처리(`/connect` → `/connect/`)와 fragment(`/connect#disconnect`) 보존을 확인한다.
- 자산: JS·CSS·폰트 응답이 200이고 올바른 `Content-Type`(`text/javascript`, `text/css`, `font/*`)인지 확인한다.
- 보안 헤더 4개가 모든 응답에 있는지 확인한다: `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`.
- 기능 OFF 상태에서 브라우저 요청 0건(외부 API·OAuth·MCP 호출 없음).
- Starter 문구 0건, 페이지 오류 0건.
- Preview URL과 workers.dev 주소가 공개되지 않는지 확인한다.

## 10. 알려진 한계

- 존재하지 않는 `/assets/*.js`도 SPA shell(200 HTML)을 받는다. 배포 직후 버전 불일치 때 JS 요청이 HTML로 응답될 수 있다. `not_found_handling` 옵션의 범위라서 이 PR에서는 막지 않았다. 9장의 자산 확인으로 배포 후 점검한다.
