import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error("Usage: node scripts/validate-host-parity.mjs <baselineOrigin> <candidateOrigin>");
  console.error("Example: node scripts/validate-host-parity.mjs https://howmanyofme-vercel.vercel.app https://howmanyofme.pages.dev");
  process.exit(1);
}

const baselineOrigin = args[0].replace(/\/+$/, "");
const candidateOrigin = args[1].replace(/\/+$/, "");

const fullnames = JSON.parse(
  fs.readFileSync(path.join(root, "src/data/generated/canonical-fullnames.json"), "utf8")
);
const surnames = JSON.parse(
  fs.readFileSync(path.join(root, "src/data/generated/canonical-surnames.json"), "utf8")
);

const urls = [
  // Homepage
  "/",

  // Every pillar page
  "/about",
  "/methodology",
  "/data",
  "/research/name-popularity-by-decade",
  "/contact",
  "/privacy",
  "/terms",
  "/disclaimer",
  "/tools",
  "/blog",
  "/similar-names",
  "/last-names",

  // 10 /name/
  "/name/James",
  "/name/Mary",
  "/name/John",
  "/name/Patricia",
  "/name/Emma",
  "/name/Liam",
  "/name/Olivia",
  "/name/Noah",
  "/name/Kyle",
  "/name/Aaron",

  // 10 /similar-names/
  "/similar-names/james",
  "/similar-names/mary",
  "/similar-names/john",
  "/similar-names/emma",
  "/similar-names/liam",
  "/similar-names/olivia",
  "/similar-names/noah",
  "/similar-names/kyle",
  "/similar-names/logan",
  "/similar-names/aaron",

  // 10 /people/
  ...fullnames.slice(0, 10).map((f) => `/people/${f.slug}`),

  // 10 /last-name/
  ...surnames.slice(0, 10).map((s) => `/last-name/${s.slug}`),

  // 10 /name-comparison/
  "/name-comparison/liam-vs-noah",
  "/name-comparison/emma-vs-olivia",
  "/name-comparison/james-vs-william",
  "/name-comparison/sophia-vs-isabella",
  "/name-comparison/lucas-vs-oliver",
  "/name-comparison/mia-vs-charlotte",
  "/name-comparison/benjamin-vs-henry",
  "/name-comparison/grace-vs-harper",
  "/name-comparison/elijah-vs-mateo",
  "/name-comparison/alexander-vs-daniel",

  // Tools
  "/tools/popularity-checker",
  "/tools/name-comparison",
  "/tools/meaning",

  // Blog posts
  "/blog/baby-name-trends",
  "/blog/top-google-baby-name-searches",
  "/blog/popular-baby-names-california",
  "/blog/popular-baby-names-texas",

  // Directory & embed
  "/names/a",
  "/embed/name/James",

  // Legacy .html and year-pattern URLs
  "/index.html",
  "/about.html",
  "/privacy.html",
  "/name-comparison.html",
  "/tools/meaning.html",
  "/blog/baby-name-trends-2025",
  "/blog/popular-baby-names-california-2026",

  // Static root directives
  "/ads.txt",
  "/robots.txt",
  "/sitemap.xml",

  // 5 invalid URLs
  "/name/nonexistent-123",
  "/name/invalidnamexyz",
  "/names/1",
  "/names/invalid",
  "/blog/nonexistent-post-xyz",
];

function normalizeLocation(locationHeader, origin) {
  if (!locationHeader) return "";
  try {
    const originHost = new URL(origin).host;
    const parsed = new URL(locationHeader, origin);
    if (parsed.host === originHost) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return parsed.href;
  } catch {
    return locationHeader;
  }
}

function normalizeContentType(value) {
  if (!value) return "";
  return value.split(";")[0].trim().toLowerCase();
}

function extractCanonical(html) {
  const match = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
  return match ? match[1].trim() : "";
}

function extractMetaRobots(html) {
  const match = html.match(/<meta[^>]*name=["']robots["'][^>]*content=["']([^"']+)["']/i);
  return match ? match[1].trim().toLowerCase() : "";
}

async function probe(origin, urlPath) {
  const target = `${origin}${urlPath}`;
  const res = await fetch(target, { redirect: "manual" });
  const contentType = normalizeContentType(res.headers.get("content-type"));
  const location = normalizeLocation(res.headers.get("location"), origin);
  const xRobotsTag = (res.headers.get("x-robots-tag") || "").trim().toLowerCase();

  let canonical = "";
  let metaRobots = "";
  if (contentType === "text/html") {
    const html = await res.text();
    canonical = extractCanonical(html);
    metaRobots = extractMetaRobots(html);
  } else {
    await res.body?.cancel();
  }

  return {
    status: res.status,
    location,
    canonical,
    robots: [xRobotsTag && `hdr:${xRobotsTag}`, metaRobots && `meta:${metaRobots}`].filter(Boolean).join(" | "),
    contentType,
  };
}

console.log(`Comparing ${urls.length} URLs:`);
console.log(`  Baseline:  ${baselineOrigin}`);
console.log(`  Candidate: ${candidateOrigin}\n`);

const rows = [];
const diffs = [];

for (const urlPath of urls) {
  const [base, cand] = await Promise.all([
    probe(baselineOrigin, urlPath),
    probe(candidateOrigin, urlPath),
  ]);

  const mismatchedFields = [];
  if (base.status !== cand.status) mismatchedFields.push(`status(${base.status} vs ${cand.status})`);
  if (base.location !== cand.location) mismatchedFields.push(`location(${base.location} vs ${cand.location})`);
  if (base.canonical !== cand.canonical) mismatchedFields.push(`canonical(${base.canonical} vs ${cand.canonical})`);
  if (base.robots !== cand.robots) mismatchedFields.push(`robots(${base.robots} vs ${cand.robots})`);
  if (base.contentType !== cand.contentType) mismatchedFields.push(`type(${base.contentType} vs ${cand.contentType})`);

  const ok = mismatchedFields.length === 0;
  const row = {
    url: urlPath,
    match: ok ? "PASS" : "DIFF",
    baseStatus: base.status,
    candStatus: cand.status,
    differences: ok ? "-" : mismatchedFields.join("; "),
  };
  rows.push(row);
  if (!ok) diffs.push(row);
}

console.table(rows);

if (diffs.length > 0) {
  console.error(`\n❌ Host parity failed: ${diffs.length}/${urls.length} URLs differed.`);
  console.table(diffs);
  process.exit(1);
}

console.log(`\n✅ Host parity passed: all ${urls.length} URLs matched.`);
