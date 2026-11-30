interface Person {
  name: string;
  description: string;
  extract: string;
  image: string | null;
  url: string;
}

export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      "Allow": "GET, OPTIONS",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
};

export const onRequestGet = async (context: { request: Request }) => {
  const url = new URL(context.request.url);
  const raw = url.searchParams.get("name");
  const name = (raw ?? "").trim().slice(0, 60);

  const defaultHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
  };

  if (!name) {
    return new Response(JSON.stringify({ people: [] }), {
      status: 200,
      headers: defaultHeaders,
    });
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
      return new Response(JSON.stringify({ people: [] }), {
        status: 200,
        headers: defaultHeaders,
      });
    }

    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title: string; snippet: string }> };
    };

    const hits = searchData?.query?.search ?? [];

    const results = await Promise.allSettled(
      hits.slice(0, 8).map(async (hit): Promise<Person | null> => {
        const summaryUrl =
          `https://en.wikipedia.org/api/rest_v1/page/summary/` +
          encodeURIComponent(hit.title);

        const summaryRes = await fetch(summaryUrl, {
          headers: { "User-Agent": "HowManyOfMe/1.0 (name statistics tool)" },
        });

        if (!summaryRes.ok) return null;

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

    const people = results
      .filter((r): r is PromiseFulfilledResult<Person> => r.status === "fulfilled" && r.value !== null)
      .map((r) => r.value);

    return new Response(JSON.stringify({ people }), {
      status: 200,
      headers: defaultHeaders,
    });
  } catch {
    return new Response(JSON.stringify({ people: [] }), {
      status: 200,
      headers: defaultHeaders,
    });
  }
};
