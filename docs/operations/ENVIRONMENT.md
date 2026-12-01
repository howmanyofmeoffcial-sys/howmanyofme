# Environment & Deployment Configuration

## 1. Runtime Environment
HowManyOfMe.co builds as a pure static site (SSG) requiring standard Node.js `22` (pinned via `.node-version`).

---

## 2. Configuration Files
- `astro.config.mjs`: Astro SSG build settings (`trailingSlash: 'never'`, `build: { format: 'file' }`, React integration, Tailwind CSS).
- `public/_redirects`: Cloudflare Pages static 301 redirect rules (legacy `.html` files, `/ads.txt`, and 2020–2035 blog year aliases).
- `public/_headers`: Cloudflare Pages response headers (`/_astro/*` immutable cache; `X-Robots-Tag: noindex` on `*.pages.dev` preview/default domains).
- `public/_routes.json`: Restricts Cloudflare Pages Function invocations to `/api/*` so static page requests never consume Function quota.
- `functions/`: Cloudflare Pages Functions (`functions/api/famous-people.ts`, `functions/api/gender-detect.ts`) with isolated `functions/tsconfig.json` (`@cloudflare/workers-types`).
- `tsconfig.json`: Strict TypeScript compiler options for `src/` and `vite.config.ts`.
- `package.json`: NPM scripts and verified dependency manifests (standardized on `npm`).

---

## 3. Environment Variables & Secrets
- `GENDERIZE_API_KEY`: API key used by `functions/api/gender-detect.ts` via `context.env.GENDERIZE_API_KEY`.
  - **Production & Preview**: `GENDERIZE_API_KEY` MUST be set as an **encrypted variable** in the Cloudflare Pages dashboard for **both Production and Preview** environments. Never commit secrets to git or `wrangler.toml`/`wrangler.jsonc`.
  - **Local development**: Put `GENDERIZE_API_KEY=...` in `.dev.vars` (gitignored) when testing with `npx wrangler pages dev dist`.
- `SITE`: Canonical origin (`https://howmanyofme.co`).
- `PUBLIC_GA_ID`: (Optional) Google Analytics Measurement ID for privacy-compliant telemetry.
- `PUBLIC_ADSENSE_CLIENT`: (Optional) Google AdSense publisher ID.
