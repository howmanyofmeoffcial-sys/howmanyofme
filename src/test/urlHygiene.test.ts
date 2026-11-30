import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { normalizeName } from "../lib/names/normalizeName";
import { getNameUrl, getNameAbsoluteUrl, getSimilarNamesUrl, getLetterUrl, getToolUrl, getBlogUrl } from "../lib/seo/canonicalUrl";
import { getName } from "../lib/names/getName";
import { evaluateNameIndexability, evaluateSimilarNamesIndexability, BLOCKED_NAME_ENTITIES } from "../lib/seo/indexability";

describe("URL Hygiene, Canonicalization & Legacy Route Rejection Tests", () => {
  it("normalizes case-sensitive variants to standard TitleCase canonical slugs", () => {
    const kyleLower = normalizeName("kyle");
    const kyleUpper = normalizeName("KYLE");
    const kyleMixed = normalizeName("KyLe");

    expect(kyleLower.slug).toBe("Kyle");
    expect(kyleUpper.slug).toBe("Kyle");
    expect(kyleMixed.slug).toBe("Kyle");
    expect(kyleLower.canonicalUrl).toBe("https://howmanyofme.co/name/Kyle");
  });

  it("handles complex names, diacritics, hyphens, and apostrophes deterministically", () => {
    const jose = normalizeName("josé");
    expect(jose.display).toBe("José");
    expect(jose.slug).toBe("José");
    expect(jose.asciiClean).toBe("Jose");

    const anneMarie = normalizeName("anne-marie");
    expect(anneMarie.display).toBe("Anne-Marie");
    expect(anneMarie.slug).toBe("Anne-Marie");

    const oconnor = normalizeName("o'connor");
    expect(oconnor.display).toBe("O'Connor");
  });

  it("generates correct lowercase canonical slugs for Similar Names", () => {
    expect(getSimilarNamesUrl("Kyle")).toBe("/similar-names/kyle");
    expect(getSimilarNamesUrl("JAMES")).toBe("/similar-names/james");
    expect(getSimilarNamesUrl("Emma")).toBe("/similar-names/emma");
  });

  it("prevents malformed URL generation and double slashes", () => {
    const nameAbs = getNameAbsoluteUrl("James");
    expect(nameAbs).toBe("https://howmanyofme.co/name/James");
    expect(nameAbs).not.toContain("/https:");
    expect(nameAbs).not.toContain("//name");

    const toolUrl = getToolUrl("/tools/popularity-checker");
    expect(toolUrl).toBe("/tools/popularity-checker");
    expect(toolUrl).not.toContain("/tools/tools");

    const blogUrl = getBlogUrl("/blog/baby-name-trends");
    expect(blogUrl).toBe("/blog/baby-name-trends");
    expect(blogUrl).not.toContain("/blog/blog");
  });

  it("strictly rejects non-name category keywords (Italy, Scandinavian, Arabic)", () => {
    expect(BLOCKED_NAME_ENTITIES.has("italy")).toBe(true);
    expect(BLOCKED_NAME_ENTITIES.has("scandinavian")).toBe(true);
    expect(BLOCKED_NAME_ENTITIES.has("arabic")).toBe(true);

    const evalItaly = evaluateNameIndexability({ name: "Italy" } as any);
    expect(evalItaly.status).toBe("EXCLUDE");

    const evalSimilarItaly = evaluateSimilarNamesIndexability({ name: "Italy" } as any);
    expect(evalSimilarItaly.status).toBe("EXCLUDE");
  });

  it("returns null for non-existent unindexed random query strings", () => {
    const random = getName("RandomNonexistentString123", false);
    expect(random).toBeNull();
  });

  it("verifies public/_redirects contains complete 301 redirects for legacy .html pages and ads.txt", () => {
    const redirectsRaw = fs.readFileSync(
      path.resolve(__dirname, "../../public/_redirects"),
      "utf8"
    );
    const redirectLines = redirectsRaw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));

    const parsedRedirects = redirectLines.map((line) => {
      const parts = line.split(/\s+/);
      return { source: parts[0], destination: parts[1], status: parts[2] };
    });

    const htmlRedirects = [
      { source: "/index.html", destination: "/" },
      { source: "/privacy.html", destination: "/privacy" },
      { source: "/terms.html", destination: "/terms" },
      { source: "/about.html", destination: "/about" },
      { source: "/contact.html", destination: "/contact" },
      { source: "/disclaimer.html", destination: "/disclaimer" },
      { source: "/methodology.html", destination: "/methodology" },
      { source: "/data.html", destination: "/data" },
      { source: "/tools.html", destination: "/tools" },
      { source: "/blog.html", destination: "/blog" },
      { source: "/last-names.html", destination: "/last-names" },
      { source: "/similar-names.html", destination: "/similar-names" },
    ];

    for (const rule of htmlRedirects) {
      const match = parsedRedirects.find((r) => r.source === rule.source);
      expect(match).toBeDefined();
      expect(match?.destination).toBe(rule.destination);
      expect(match?.status).toBe("301");
    }

    const adsTxtRule = parsedRedirects.find((r) => r.source === "/ads.txt");
    expect(adsTxtRule).toBeDefined();
    expect(adsTxtRule?.destination).toContain("adstxt.journeymv.com");
    expect(adsTxtRule?.status).toBe("301");
  });
});
