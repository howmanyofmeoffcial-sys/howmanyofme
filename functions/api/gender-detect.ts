interface Env {
  GENDERIZE_API_KEY?: string;
}

const FALLBACK_RESPONSE = { ok: false, fallback: true };
const TIMEOUT_MS = 1200;

function jsonResponse(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const text = await request.text();
    if (!text) return {};
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function cleanName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/[^A-Za-z]/g, "").slice(0, 80) : "";
}

function cleanCountry(value: unknown): string {
  if (typeof value !== "string") return "";
  const country = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : "";
}

function logEvent(event: string, meta: Record<string, unknown> = {}): void {
  // Structured log with no secrets — safe to surface in Cloudflare Pages logs.
  try {
    console.log(JSON.stringify({ scope: "gender-detect", event, ...meta }));
  } catch {
    /* ignore */
  }
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: "GET, POST, OPTIONS",
      },
    });
  }

  // Health check — never exposes the key, only whether it is configured.
  if (request.method === "GET") {
    return jsonResponse({
      ok: true,
      service: "gender-detect",
      apiKeyConfigured: Boolean(env.GENDERIZE_API_KEY),
      timeoutMs: TIMEOUT_MS,
      timestamp: new Date().toISOString(),
    });
  }

  if (request.method !== "POST") {
    return jsonResponse(
      { ok: false, error: "METHOD_NOT_ALLOWED" },
      405,
      { Allow: "GET, POST, OPTIONS" },
    );
  }

  const body = await parseBody(request);
  const name = cleanName(body.name);
  const country = cleanCountry(body.country);
  const apiKey = env.GENDERIZE_API_KEY;

  if (!name) {
    logEvent("invalid_name", { hasKey: Boolean(apiKey) });
    return jsonResponse(FALLBACK_RESPONSE);
  }
  if (!apiKey) {
    logEvent("missing_api_key");
    return jsonResponse(FALLBACK_RESPONSE);
  }

  const nameLen = name.length;
  const start = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = new URL("https://api.genderize.io/");
    url.searchParams.set("name", name);
    url.searchParams.set("apikey", apiKey);
    if (country) url.searchParams.set("country_id", country);

    const response = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (!response.ok) {
      logEvent("upstream_error", { status: response.status, nameLen, country, durationMs: Date.now() - start });
      return jsonResponse(FALLBACK_RESPONSE);
    }

    const data = (await response.json()) as {
      name?: unknown;
      gender?: unknown;
      probability?: unknown;
      count?: unknown;
    };

    if ((data.gender !== "male" && data.gender !== "female") || typeof data.probability !== "number") {
      logEvent("unrecognized", { nameLen, country, durationMs: Date.now() - start });
      return jsonResponse(FALLBACK_RESPONSE);
    }

    logEvent("ok", { nameLen, country, gender: data.gender, durationMs: Date.now() - start });
    return jsonResponse({
      ok: true,
      fallback: false,
      name: typeof data.name === "string" ? data.name : name,
      gender: data.gender,
      confidence: Math.round(Math.max(0, Math.min(1, data.probability)) * 100),
      count: typeof data.count === "number" ? data.count : 0,
      source: "genderize",
    });
  } catch (err) {
    const aborted = (err as { name?: string } | null)?.name === "AbortError";
    logEvent(aborted ? "timeout" : "exception", {
      nameLen,
      country,
      durationMs: Date.now() - start,
      errorType: (err as { name?: string } | null)?.name || "Error",
    });
    return jsonResponse(FALLBACK_RESPONSE);
  } finally {
    clearTimeout(timeout);
  }
};
