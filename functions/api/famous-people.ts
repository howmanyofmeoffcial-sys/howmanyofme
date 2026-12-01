interface Env {}

interface Person {
  name: string;
  description: string;
  extract: string;
  image: string | null;
  url: string;
}

const RESPONSE_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
  "Content-Type": "application/json; charset=utf-8",
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: RESPONSE_HEADERS,
  });
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request } = context;

  if (request.method !== "GET") {
    return new Response(null, {
      status: 405,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  }

  const reqUrl = new URL(request.url);
  const raw = reqUrl.searchParams.get("name") ?? "";
  const name = raw.trim().slice(0, 60);

  if (!name) {
    return jsonResponse({ people: [] });
  }

  const cacheUrl = new URL(reqUrl.origin + reqUrl.pathname);
  cacheUrl.searchParams.set("name", name.toLowerCase());
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const cache = caches.default;

  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?` +
      `action=query&list=search&srsearch=${encodeURIComponent(name + " person biography")}` +
      `&srlimit=10&srnamespace=0&format=json&origin=*`;

    const searchRes = await fetch(searchUrl, {
      headers: { "User-Agent": "HowManyOfMe/1.0 (name statistics tool)" },
    });

    if (!searchRes.ok) {
      return jsonResponse({ people: [] });
    }

    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title: string; snippet: string }> };
    };

    const hits = searchData?.query?.search ?? [];

    let summarySucceeded = hits.length === 0;
    const results = await Promise.allSettled(
      hits.slice(0, 8).map(async (hit): Promise<Person | null> => {
        const summaryUrl =
          `https://en.wikipedia.org/api/rest_v1/page/summary/` +
          encodeURIComponent(hit.title);

        const summaryRes = await fetch(summaryUrl, {
          headers: { "User-Agent": "HowManyOfMe/1.0 (name statistics tool)" },
        });

        if (!summaryRes.ok) return null;
        summarySucceeded = true;

        const data = (await summaryRes.json()) as {
          type?: string;
          title?: string;
          description?: string;
          extract?: string;
          thumbnail?: { source?: string };
          content_urls?: { desktop?: { page?: string } };
        };

        if (data.type !== "standard") return null;
        if (!data.description) return null;

        const desc = (data.description ?? "").toLowerCase();
        const isPlace = /city|town|village|municipality|country|river|mountain|district/.test(desc);
        const isConcept = /film|movie|album|song|book|novel|television|tv series/.test(desc);
        if (isPlace || isConcept) return null;

        return {
          name: data.title ?? hit.title,
          description: data.description ?? "",
          extract: (data.extract ?? "").slice(0, 220),
          image: data.thumbnail?.source ?? null,
          url:
            data.content_urls?.desktop?.page ??
            `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title)}`,
        };
      }),
    );

    if (!summarySucceeded) {
      return jsonResponse({ people: [] });
    }

    const people = results
      .filter((r): r is PromiseFulfilledResult<Person> => r.status === "fulfilled" && r.value !== null)
      .map((r) => r.value)
      .slice(0, 6);

    const response = jsonResponse({ people });
    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch {
    return jsonResponse({ people: [] });
  }
};
