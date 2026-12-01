import fs from "node:fs";

/**
 * Parse a Cloudflare Pages `_redirects` file into structured rules.
 * Ignores blank lines and `#` comments.
 */
export function parseRedirectsContent(content) {
  const rules = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const [source, destination, rawStatus] = parts;
    const status = rawStatus ? Number.parseInt(rawStatus, 10) : 302;
    rules.push({
      source,
      destination,
      status: Number.isFinite(status) ? status : 302,
    });
  }
  return rules;
}

export function loadRedirectsFile(filePath) {
  return parseRedirectsContent(fs.readFileSync(filePath, "utf8"));
}
