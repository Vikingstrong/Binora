// Serve the API's Swagger assets on the web origin; mutations still use the
// allowlisted /api/auth proxy with normal session, Origin and role checks.
const assets = new Set([
  "",
  "openapi.json",
  "swagger-ui.css",
  "swagger-ui-bundle.js",
  "swagger-ui-standalone-preset.js",
  "swagger-ui-init.js",
  "favicon-16x16.png",
  "favicon-32x32.png",
]);
export async function GET(
  _request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const path = ((await context.params).path ?? []).join("/");
  if (!assets.has(path)) return new Response(null, { status: 404 });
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
    const upstream = await fetch(new URL(`/docs/${path}`, origin), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!upstream.ok)
      return new Response(null, {
        status: upstream.status === 404 ? 404 : 503,
      });
    const contentType =
      upstream.headers.get("content-type") ?? "application/octet-stream";
    const body = contentType.includes("text/html")
      ? (await upstream.text())
          .replaceAll("./swagger-ui", "/docs/swagger-ui")
          .replaceAll("./favicon", "/docs/favicon")
      : await upstream.arrayBuffer();
    return new Response(body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
