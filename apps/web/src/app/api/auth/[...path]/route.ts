import { NextResponse } from "next/server";

const uuid = "[0-9a-fA-F-]{36}";
const allowed: Record<string, RegExp> = {
  GET: new RegExp(`^(me|company/${uuid})$`),
  POST: /^(register|login|logout|owner\/transfer)$/,
  DELETE: /^account$/,
  PUT: new RegExp(`^admins/${uuid}$`),
};
const fail = (status: number, code: string, message: string) =>
  NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 8192) {
      await reader.cancel();
      throw new Error("BODY_LIMIT");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function proxy(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const path = (await context.params).path.join("/");
  if (!allowed[request.method]?.test(path))
    return fail(404, "NOT_FOUND", "Объект не найден");
  try {
    const production = process.env.NODE_ENV === "production";
    const configuredOrigin = process.env.APP_ORIGIN;
    if (production && !configuredOrigin)
      return fail(503, "UNAVAILABLE", "Сервис временно недоступен");
    const origin = new URL(configuredOrigin ?? "http://localhost:3000");
    if (
      !["http:", "https:"].includes(origin.protocol) ||
      origin.origin !== origin.href.replace(/\/$/, "") ||
      (production && origin.protocol !== "https:")
    )
      return fail(503, "UNAVAILABLE", "Сервис временно недоступен");
    const mutating = request.method !== "GET";
    if (
      mutating &&
      (request.headers.get("origin") !== origin.origin ||
        request.headers.get("x-binora-request") !== "1" ||
        request.headers
          .get("content-type")
          ?.split(";")[0]
          .trim()
          .toLowerCase() !== "application/json")
    )
      return fail(403, "FORBIDDEN", "Доступ запрещён");
    const target = new URL(
      process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000",
    );
    if (
      !["http:", "https:"].includes(target.protocol) ||
      target.username ||
      target.password ||
      target.pathname !== "/" ||
      target.search ||
      target.hash
    )
      return fail(503, "UNAVAILABLE", "Сервис временно недоступен");
    const cookieName = production ? "__Host-binora_session" : "binora_session";
    const cookie = (request.headers.get("cookie") ?? "")
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.startsWith(cookieName + "="))
      .join("; ");
    const headers: Record<string, string> = { Cookie: cookie };
    if (mutating)
      Object.assign(headers, {
        Origin: origin.origin,
        "X-Binora-Request": "1",
        "Content-Type": "application/json",
      });
    let body: string | undefined;
    if (mutating) {
      try {
        body = await readBody(request);
        JSON.parse(body);
      } catch {
        return fail(400, "INVALID_REQUEST", "Некорректный запрос");
      }
    }
    const upstream = await fetch(new URL(`/auth/${path}`, target), {
      method: request.method,
      headers,
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const response = new NextResponse(
      upstream.status === 204 ? null : await upstream.text(),
      {
        status: upstream.status,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json",
        },
      },
    );
    for (const value of upstream.headers.getSetCookie()) {
      if (value.startsWith(cookieName + "="))
        response.headers.append("Set-Cookie", value);
    }
    if (upstream.headers.has("retry-after"))
      response.headers.set("Retry-After", upstream.headers.get("retry-after")!);
    return response;
  } catch {
    return fail(503, "UNAVAILABLE", "Сервис временно недоступен");
  }
}
export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const DELETE = proxy;
