# Cloudflare Pages Migration Runbook

This document captures the architecture, configuration decisions, local verification results, rollback procedure, and cutover checklist for migrating **HowManyOfMe.co** from Vercel to Cloudflare Pages with zero SEO or feature regression.

---

## 1. Architecture Summary

- **Static Site Generation (SSG)**: Kept pure Astro SSG (`output` unchanged, no `@astrojs/cloudflare` adapter).
- **Clean Slashless URLs**: `astro.config.mjs` sets `trailingSlash: 'never'` and `build: { format: 'file' }`, generating `about.html`, `name/Aaron.html`, `index.html`, and `404.html` inside `dist/`. Cloudflare Pages serves extensionless paths (`/about`, `/name/Aaron`) with HTTP `200` and normalizes trailing slashes (`/about/`) and sub-path `.html` requests (`/tools/meaning.html`) via automatic `308` redirects.
- **API Endpoints (Cloudflare Pages Functions)**:
  - `functions/api/famous-people.ts` (`GET /api/famous-people?name=...`): Preserves Wikipedia two-step lookup, filtering, response shape, CORS/cache headers, and adds Cloudflare Cache API caching normalized on lowercase `name` (`caches.default`, `context.waitUntil(cache.put(...))`), never caching upstream failures.
  - `functions/api/gender-detect.ts` (`GET`/`POST`/`OPTIONS /api/gender-detect`): Preserves health check, `OPTIONS` `204` (`Allow: GET, POST, OPTIONS`), `405` `METHOD_NOT_ALLOWED`, `cleanName`/`cleanCountry`, `1200 ms` `AbortController` timeout, structured non-secret logging, and reads `context.env.GENDERIZE_API_KEY`.
  - `functions/tsconfig.json`: Isolates `@cloudflare/workers-types` to `functions/` without affecting `src/` or `npm run check`.
- **Edge Routing, Redirects & Headers**:
  - `public/_routes.json`: `{ "version": 1, "include": ["/api/*"], "exclude": [] }` ensures only `/api/*` requests invoke Pages Functions; static pages do not consume Function quota.
  - `public/_redirects`: 80 static `301` rules covering `/ads.txt` (Journey), root legacy `.html` (and `/about.hml`), `/blog/how-many-people-have-my-name-questions -> /#faq`, and explicit 2020–2035 rules for the four blog year families.
  - `public/_headers`: Immutable 1-year `Cache-Control` for `/_astro/*` and `X-Robots-Tag: noindex` for `https://:project.pages.dev/*` and `https://:version.:project.pages.dev/*` (never applied to the custom domain).
- **Package Manager & Node**: Standardized on `npm` with `.node-version` set to `22`. `vitest.config.ts` uses `@vitejs/plugin-react` because `@vitejs/plugin-react-swc@^3.11.0` only declares peer support up to Vite 7 while Astro 7 installs Vite 8.

---

## 2. Key Decisions & Guardrails

1. **No `wrangler.toml` or `wrangler.jsonc`**: Omitted intentionally so dashboard environment variables remain editable on a Git-connected Pages project. Local testing uses CLI flags and gitignored `.dev.vars`.
2. **Rollback Artifacts Preserved**: `vercel.json` and the root `api/` folder remain untouched during the parallel run and 7–14 day stabilization window.
3. **Host Parity Verification**: Run `npm run validate:host-parity -- <baselineOrigin> <candidateOrigin>` (`scripts/validate-host-parity.mjs`) to compare ~82 representative URLs across status, `Location` path, `<link rel="canonical">`, `X-Robots-Tag` / `<meta name="robots">`, and `content-type`.

---

## 3. Local Verification Results (`npx wrangler pages dev dist --port 8788`)

| Request | Observed Behavior |
| :--- | :--- |
| `GET /` | `200 OK`, `Cache-Control: public, max-age=0, must-revalidate`, no redirect |
| `GET /about` | `200 OK`, no redirect |
| `GET /about/` | `308 Permanent Redirect` -> `Location: /about` |
| `GET /about.html`, `GET /index.html` | `301 Moved Permanently` -> `/about` and `/` |
| `GET /name/James`, `GET /name/Aaron/` | `200 OK`; `308 Permanent Redirect` -> `Location: /name/Aaron` |
| `GET /tools/meaning.html` | `308 Permanent Redirect` -> `Location: /tools/meaning` |
| `GET /name/nonexistent-123` | `404 Not Found` serving `dist/404.html` |
| `GET /blog/baby-name-trends-2025` | `301 Moved Permanently` -> `Location: /blog/baby-name-trends` |
| `GET /blog/how-many-people-have-my-name-questions` | `301 Moved Permanently` -> `Location: /#faq` (fragment preserved) |
| `GET /ads.txt` | `301 Moved Permanently` -> `https://adstxt.journeymv.com/sites/4521ab76-baf8-4ec9-ae60-73e3b33b5a2b/ads.txt` |
| `GET /robots.txt`, `GET /sitemap.xml` | `200 OK`, byte-for-byte identical to `public/robots.txt` and `dist/sitemap.xml` |
| `GET /googlebe8b9a62790246a0.html` | `308 Permanent Redirect` -> `Location: /googlebe8b9a62790246a0` |
| `GET /name/james` (lowercase) | Local macOS APFS is case-insensitive (`200 OK` serving `Name/James`); live `https://howmanyofme.co/name/james` returned `402` (`x-vercel-error: DEPLOYMENT_DISABLED`) |
| `GET /api/famous-people?name=John` | `200 OK` `{people:[...]}` (6 items, `Access-Control-Allow-Origin: *`, `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800`); second call (`?name=john`) served from cache (`CF-Cache-Status: HIT`, `5ms`) |
| `GET /api/famous-people` (no name) | `200 OK` `{"people":[]}` |
| `POST /api/famous-people` | `405 Method Not Allowed` |
| `GET /api/gender-detect` | `200 OK` health JSON (`apiKeyConfigured: false` without `.dev.vars`, `true` with `.dev.vars`), key never exposed |
| `POST /api/gender-detect` `{"name":"Alex"}` | `200 OK` `{"ok":false,"fallback":true}` without key; with dummy key hit 1200ms `AbortController` timeout (`errorType: "AbortError"`) and returned `{"ok":false,"fallback":true}` |
| `OPTIONS /api/gender-detect` | `204 No Content` with `Allow: GET, POST, OPTIONS` |
| `GET /_astro/<hashed>.js` | `200 OK` with `Cache-Control: public, max-age=31536000, immutable` |
| `Host: *.pages.dev` vs `howmanyofme.co` | `Host: howmanyofme.pages.dev` and `Host: preview.howmanyofme.pages.dev` returned `x-robots-tag: noindex`; `Host: howmanyofme.co` did not |

---

## 4. Rollback Plan

1. Keep the existing Vercel project, `vercel.json`, and root `api/` folder intact for 7–14 days post-cutover.
2. If any P0/P1 regression is detected after cutover, revert DNS records for `howmanyofme.co` and `www.howmanyofme.co` back to Vercel immediately.
3. Only after the 7–14 day stability window completes cleanly should a cleanup PR remove `vercel.json`, `api/`, and Vercel references.

---

## 5. Owner Checklist

### Before cutover
- A. DNS must be on Cloudflare. Pages apex custom domains require the zone to use Cloudflare nameservers. If it is not yet there: add the site, import and double-check every record (MX, SPF/DKIM TXT, and so on), lower TTLs 24h ahead, then switch nameservers at the registrar.
- B. Search Console: add a DNS TXT verification for a Domain property (and keep the existing one) so verification does not depend on the .html file that Pages redirects.
- C. Create the Pages project: connect the GitHub repo, production branch main, build command npm run build, output directory dist. Variables: GENDERIZE_API_KEY (encrypted, Production and Preview), optional NODE_VERSION=22. Set a recent Functions compatibility date in project settings.
- D. Deploy to *.pages.dev, then run npm run validate:host-parity with the Vercel URL as baseline and the pages.dev URL as candidate. Confirm the noindex header on pages.dev.
- E. Zone settings: turn OFF Rocket Loader, Email Address Obfuscation and Auto Minify (if shown). Under Security > Bots, make sure Bot Fight Mode, Block AI Bots and Managed robots.txt do not override your robots.txt (it deliberately allows GPTBot, PerplexityBot, Google-Extended, Mediapartners-Google, AdsBot-Google). Turn on Always Use HTTPS. Do NOT enable HSTS yet.
- F. www redirect: make sure www.howmanyofme.co has a proxied (orange cloud) DNS record, then create a Single Redirect rule: hostname equals www.howmanyofme.co, dynamic target concat("https://howmanyofme.co", http.request.uri.path), preserve query string, status 301.

### Cutover
- G. Add howmanyofme.co (and www) as custom domains on the Pages project, wait for the certificate to become active, then run the parity script again against the live domain.

### After cutover (first 48 hours, then weekly for a month)
- H. In Search Console run live URL tests on the homepage, one /name/ page and /ads.txt; watch Crawl Stats and Pages indexing for spikes in 404/5xx or redirects. Confirm AdSense/Journey ads render and the GA4 stream (G-Q1NTDXVHWE) shows realtime hits. Watch Cloudflare Functions request counts against the 100,000/day free limit; if you get close, move to Workers Paid.
- I. Keep the Vercel project for 7 to 14 days as a rollback (rollback means pointing DNS back). When stable, tell the agent to do the cleanup commit: remove vercel.json and the root api/ folder, drop remaining Vercel mentions, and disconnect the domain from Vercel.
