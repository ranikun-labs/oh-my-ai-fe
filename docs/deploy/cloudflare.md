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
- 이 저장소에는 Worker 코드가 없으므로 헤더 누락 위험은 없다. Worker를 추가하면 헤더 적용 범위를 다시 확인한다.

## 4. 빌드와 배포 절차

- 빌드: `pnpm build`(client, SSR, prerender, prerender 검증). 출력은 `dist/`.
- 빌드 시 `VITE_*`는 비워 둔다. Beta, OAuth, MCP 기능은 OFF다. 값은 번들에 공개되므로 Secret을 넣지 않는다.
- Production 브랜치: `main`. Preview 배포는 OFF다.
- 배포 명령 검증: `pnpm dlx wrangler@4.173.1 deploy --dry-run`(인증 없이 설정만 확인). 실제 `wrangler deploy`는 Owner Gate 승인 뒤에만 한다.
- wrangler 버전 고정: `pnpm dlx`로 `4.173.1`을 쓴다. devDependency로 고정하는 것은 보류했다. 추가하면 esbuild·workerd 빌드 스크립트 허용(`allowBuilds`) 결정이 필요하고 lockfile의 기존 peer 항목도 바뀐다. 이 결정은 Infra/Owner가 한다.
- Node 22.23.1, pnpm 11.15.1은 `.nvmrc`·`.node-version`·`packageManager`·CI와 이미 일치한다(변경 없음).
- 배포 자동화는 이 저장소에 없다. Owner 승인 뒤 별도 PR로 추가한다.

## 5. 검증 상태

- 로컬 빌드와 `pnpm verify`: 이 PR에서 실행.
- `wrangler deploy --dry-run`(4.173.1): 성공. dist 12개 파일 읽음, binding 없음, 인증 불필요.
- 로컬 `wrangler dev --local`: `/`, `/apply`, `/oauth/disconnect`, `/no-such-path` → 200. `/connect`, `/beta` → 307(`/connect/`, `/beta/`, `html_handling` 기본 동작). 모든 경로에 보안 헤더 4개 확인.
- 위험(알려진 한계): 존재하지 않는 `/assets/*.js`도 SPA shell(200 HTML)을 받는다. 배포 직후 버전 불일치 때 JS 요청이 HTML로 응답될 수 있다. `not_found_handling` 옵션의 범위라서 이번 PR에서는 막지 않았다. 배포 후 확인 항목으로 둔다.
- 실제 배포, 도메인 연결, 프리뷰, 실배포 헤더 확인: NOT_RUN(Owner Gate).
