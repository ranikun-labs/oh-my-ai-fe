# React Product Foundation

A minimal React product starter with localized public pages, a mobile-first application shell,
typed ko/en messages, four-path pre-rendering, accessible navigation, reusable UI primitives, and
an optional-ready Capacitor configuration.

## Quick start

Requirements:

- Node 22 (`22.23.1` is pinned)
- pnpm 11 (`11.15.1` is pinned through Corepack)

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

## Routes

The current product routes are the Dev AI beta pages. They are defined in
`src/constants/routes.ts` and assembled only in `src/app/AppRouter.tsx`:

```text
/                   product landing (pre-rendered)
/beta               redirect to /beta/signup while applications are closed (SPA only)
/connect            connection status and disconnect (pre-rendered)
/login              login (pre-rendered)
/login/google/confirm  Google sign-up confirmation, closed unless its switch is on (SPA only)
/password-reset     password reset, closed unless its switch is on (SPA only)
/beta/result        application result (SPA only, not pre-rendered)
/invite             invite link check (SPA only, not pre-rendered)
/oauth/consent      OAuth consent (SPA only, not pre-rendered)
/status             legacy redirect to /connect#availability
/oauth/disconnect   legacy redirect to /connect#disconnect
*                   product not-found page
```

The Starter paths `/:locale`, `/:locale/features`, and `/app/*` are not registered. Any of them
shows the product not-found page. The `/app/*` bottom tabs in `src/constants/navigation.ts` and the
Starter example pages are kept only as a template reference until they are removed.

Route constants and builders live in `src/constants/routes.ts`. Change routes there first, then
update `src/app/AppRouter.tsx` and the pre-render manifest. Bottom tabs are configured once in
`src/constants/navigation.ts`; labels remain in the typed dictionaries.

## Customize before use

- [ ] Change the `package.json` package name and description.
- [ ] Replace the HTML title and description in `index.html`.
- [ ] Replace the brand name in `src/i18n/messages/`.
- [ ] Replace color and typography tokens in `src/styles/globals.css`.
- [ ] Replace public and app routes in `src/constants/routes.ts`.
- [ ] Replace bottom navigation in `src/constants/navigation.ts`.
- [ ] Replace all ko/en product copy while keeping both dictionary shapes aligned.
- [ ] Change the `react-product-foundation.language` local-storage key.
- [ ] Change Capacitor `appId`.
- [ ] Change Capacitor `appName`.
- [ ] Change the four pre-render paths and their tests.
- [ ] Remove or replace `ComplianceNotice`.
- [ ] Replace the example items.
- [ ] Add the product's analytics and error monitoring.
- [ ] Add reviewed privacy and legal text.

### Capacitor

Capacitor dependencies and `capacitor.config.ts` are included, but native projects are deliberately
absent. The checked-in values are placeholders:

- `appId`: `com.example.reactproductfoundation`
- `appName`: `React Product Foundation`

Change both to official product values **before** running any native initialization command. Do not
run `cap add ios` or `cap add android` while the placeholder identity remains. The web output is
`dist`.

### Font

Pretendard Variable is self-hosted in `src/assets/fonts/` and its license is included beside it.
To replace it:

1. Add the replacement font file and required license or attribution.
2. Update `src/styles/fonts.css`.
3. Update `--font-sans` in `src/styles/globals.css`.
4. Remove the Pretendard file and license only after no CSS references remain.

### Localization

Public locale is URL-owned. App locale is stored under
`react-product-foundation.language`, with `navigator.languages` and `ko` as fallbacks.
`I18nProvider` keeps `<html lang>` synchronized. Add a locale by updating the locale allowlist,
both typed message resources, public path generation, pre-render expectations, and tests.

### Pre-rendering

`pnpm build` produces static HTML for `/`, `/connect`, `/guide`, and `/login` (the approved list in
`src/prerender/manifest.ts`). Other routes stay SPA-only and use the unmarked `dist/index.html`
shell as the host fallback. Update `src/prerender/manifest.ts` and
`scripts/verify-prerender-output.mjs` together when public paths change.

### SPA Host Rewrite

The app uses `BrowserRouter`, so direct navigation and page refreshes on SPA-only routes such as
`/invite` need the host to fall back to `index.html`:

- The deploy target is Cloudflare Workers Static Assets (`wrangler.jsonc`, `assets.directory` = `./dist`).
  The SPA fallback is `assets.not_found_handling: "single-page-application"`. `public/_redirects` is not used,
  because Workers applies a `/* /index.html 200` rule to asset requests too. `pnpm verify:prerender` checks that
  `dist/_redirects` does not exist.
- The four pre-rendered pages are served as static files before the fallback. Unknown paths fall back to the SPA shell.
- Deploy settings and the Owner Gate are in `docs/deploy/cloudflare.md`.

### Compliance notice

`src/components/ComplianceNotice.tsx` is an independent, informational example with no title,
action, or product-specific legal language. Remove it when the product does not need a notice, or
replace its dictionary message after policy review.

## Verification

```sh
corepack pnpm format:check
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm test:e2e
corepack pnpm verify:full
```

Playwright covers 375 px, 480 px, and a centered 480 px app frame in a 1024 px viewport.

To test the production build that opens log-in and the Claude connection but keeps sign-up closed, set the three public
addresses and leave the other switches empty. The API is mocked.

```sh
export VITE_BETA_API_ORIGIN=https://api.devai.ranikunlabs.com
export VITE_MCP_SERVER_URL=https://mcp.devai.ranikunlabs.com/mcp
export VITE_OAUTH_ISSUER_ORIGIN=https://oauth.devai.ranikunlabs.com
corepack pnpm build && DEVAI_LOGIN_ONLY_E2E=1 corepack pnpm test:e2e
```

To test the screens with sign-up open, build into the temporary folder and point Playwright at it. The API is mocked,
and the build cannot be written to `dist/`. The default `pnpm test:e2e` still covers the closed build.

```sh
export VITE_BETA_API_ORIGIN=https://api.devai.ranikunlabs.com
export VITE_MCP_SERVER_URL=https://mcp.devai.ranikunlabs.com/mcp
export VITE_OAUTH_ISSUER_ORIGIN=https://oauth.devai.ranikunlabs.com
export VITE_DEVAI_SIGNUP_OPEN=true VITE_DEVAI_DISCONNECT_ENABLED=true
export VITE_DEVAI_PASSWORD_RESET_ENABLED=true
export DEVAI_E2E_OUT_DIR=node_modules/.cache/devai-e2e-mock DEVAI_MOCK_E2E=1
corepack pnpm build:e2e-mock && corepack pnpm test:e2e

# with "Continue with Google" turned on
export VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true VITE_DEVAI_GOOGLE_BUTTON_ENABLED=true
corepack pnpm build:e2e-mock && DEVAI_GOOGLE_MOCK_E2E=1 corepack pnpm test:e2e

# with the Google screens on but the button hidden
unset VITE_DEVAI_GOOGLE_BUTTON_ENABLED
corepack pnpm build:e2e-mock && DEVAI_GOOGLE_SCREENS_E2E=1 corepack pnpm test:e2e
```

The Document Hub screens (`/documents`) run on in-memory sample data unless the build sets
`VITE_DEVAI_DOCUMENT_HUB_API=true`. They are off by default, and a production build with the switch on fails. The menu item shows only while
signed in. Add `?mock=normal` to preview without signing in, or `?mock=empty`, `full`, `conflict`, `offline`,
`signed-out`, `forbidden`, `near-limit` or `loading` to the address to see a state.

```sh
VITE_DEVAI_DOCUMENT_HUB_ENABLED=true corepack pnpm dev

VITE_BETA_API_ORIGIN=https://api.devai.ranikunlabs.com VITE_DEVAI_DOCUMENT_HUB_ENABLED=true corepack pnpm build:e2e-mock
DEVAI_E2E_OUT_DIR=node_modules/.cache/devai-e2e-mock DEVAI_DOCUMENT_HUB_E2E=1 corepack pnpm test:e2e e2e/document-hub.spec.ts
```

## Provenance

This repository uses a clean initial history. It selectively extracts reusable structure from a
verified foundation rather than carrying product history or copying product screens verbatim. See
[the provenance record](docs/provenance.md).
