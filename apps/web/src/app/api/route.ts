// The Swagger web server prefix also serves the API's public starter response.
export async function GET() {
  try {
    const origin = new URL(
      process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000",
    );
    if (
      !["http:", "https:"].includes(origin.protocol) ||
      origin.username ||
      origin.password ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash
    )
      throw new Error("Invalid API origin");
    const response = await fetch(origin, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Unavailable");
    return new Response(await response.text(), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: { code: "UNAVAILABLE", message: "Сервис временно недоступен" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
