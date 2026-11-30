# Environment & Deployment Configuration

## 1. Runtime Environment
HowManyOfMe.co builds as a pure static site (SSG) on Cloudflare Pages with Cloudflare Pages Functions for backend API routes. Requires standard Node.js $\ge 18$ / $\ge 20$.

---

## 2. Configuration Files
- `astro.config.mjs`: Astro build settings (`output: 'static'`, `trailingSlash: 'never'`, React integration, Tailwind CSS).
- `wrangler.toml`: Cloudflare Pages local development configuration and compatibility dates.
- `public/_headers`: Security headers (HSTS, Content-Security-Policy, iframe embedding rules) and cache-control headers.
- `public/_redirects`: Cloudflare Pages 301 redirects for legacy routes, .html extensions, and ads.txt.
- `tsconfig.json`: Strict TypeScript compiler options.
- `package.json`: NPM scripts and verified dependency manifests.

---

## 3. Environment Variables (Cloudflare Pages Dashboard)
- `GENDERIZE_API_KEY`: API key for upstream gender detection lookups in `/functions/api/gender-detect.ts`.
- `SITE`: Canonical origin (`https://howmanyofme.co`).
- `PUBLIC_GA_ID`: (Optional) Google Analytics Measurement ID for privacy-compliant telemetry.
- `PUBLIC_ADSENSE_CLIENT`: (Optional) Google AdSense publisher ID.
