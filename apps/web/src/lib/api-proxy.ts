import { NextResponse } from "next/server";

const uuid = "[0-9a-fA-F-]{36}";
const allowed: Record<string, RegExp> = {
  GET: new RegExp(`^(me|company/${uuid})$`),
  POST: /^(register|login|logout|owner\/transfer)$/,
  DELETE: /^account$/,
  PUT: new RegExp(`^admins/${uuid}$`),
};
const ownerAllowed: Record<string, RegExp> = {
  GET: new RegExp(`^(homepage|users|developers|developers/${uuid}/projects)$`),
  POST: new RegExp(`^(developers|developers/${uuid}/projects)$`),
  PUT: new RegExp(`^(homepage|developers/${uuid}(/projects/${uuid})?)$`),
};
const adminAllowed: Record<string, RegExp> = {
  DELETE: new RegExp(`^buildings/${uuid}/(photos|plans)/${uuid}$`),
  GET: new RegExp(
    `^(buildings/${uuid}/(floors|floors/[0-9]+/layout(/drawing)?|plans|plans/${uuid}/(editor|drawing)|photos/${uuid})|company|projects|projects/${uuid}/(buildings|environment))$`,
  ),
  POST: new RegExp(
    `^(projects/${uuid}/(buildings|environment/preview)|buildings/${uuid}/(preview|generate|floors/[0-9]+/layout/(drawing|copy|range-preview|range-apply)|plans|apartments/${uuid}/photos|floors/[0-9]+/apartments))$`,
  ),
  PUT: new RegExp(
    `^(buildings/${uuid}/floors/[0-9]+/layout|buildings/${uuid}/plans/${uuid}(/editor)?|buildings/${uuid}/floors/[0-9]+/apartments/${uuid}|company|projects/${uuid}/(construction|environment)|projects/${uuid}/buildings/${uuid})$`,
  ),
};
const mediaAllowed: Record<string, RegExp> = {
  GET: new RegExp(
    `^(drawings/${uuid}\\.webp|apartment-photos/${uuid}|${uuid}|logos/${uuid}|developers/${uuid}/logo|(developers|projects)/${uuid})$`,
  ),
  POST: new RegExp(`^((developers|projects)/${uuid}|developers/${uuid}/logo)$`),
  PUT: new RegExp(`^(${uuid}/cover|developers/${uuid}/(logo|profile))$`),
  DELETE: new RegExp(`^${uuid}$`),
};
const publicationsAllowed: Record<string, RegExp> = {
  GET: new RegExp(
    `^((developers|projects)(/${uuid})?|apartments/project/${uuid})$`,
  ),
};
const messagesAllowed: Record<string, RegExp> = {
  GET: new RegExp(`^(inbox|apartments/${uuid}|${uuid}(/recipients)?)$`),
  POST: new RegExp(`^(apartments/${uuid}|${uuid}/(send|claim|transfer))$`),
};
const viewerAllowed: Record<string, RegExp> = {
  PUT: new RegExp(`^apartments/${uuid}/furniture$`),
  GET: new RegExp(`^apartments/${uuid}/(access|geometry|furniture)$`),
  POST: new RegExp(`^apartments/${uuid}/unlock$`),
};
const fail = (status: number, code: string, message: string) =>
  NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );

async function readBody(request: Request, binary = false, jsonLimit = 8192) {
  const reader = request.body?.getReader();
  if (!reader) return binary ? new Uint8Array() : "";
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > (binary ? 5 * 1024 * 1024 + 8192 : jsonLimit)) {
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
  return binary
    ? bytes
    : new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export async function proxy(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
  namespace:
    | "auth"
    | "owner"
    | "admin"
    | "media"
    | "publications"
    | "messages"
    | "viewer" = "auth",
) {
  const path = (await context.params).path.join("/");
  if (
    !(
      namespace === "viewer"
        ? viewerAllowed
        : namespace === "messages"
          ? messagesAllowed
          : namespace === "owner"
            ? ownerAllowed
            : namespace === "admin"
              ? adminAllowed
              : namespace === "media"
                ? mediaAllowed
                : namespace === "publications"
                  ? publicationsAllowed
                  : allowed
    )[request.method]?.test(path)
  )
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
    const multipart =
      (namespace === "admin" &&
        request.method === "PUT" &&
        new RegExp(`^buildings/${uuid}/plans/${uuid}$`).test(path)) ||
      (namespace === "admin" &&
        request.method === "POST" &&
        /\/(plans|photos|layout\/drawing)$/.test(path)) ||
      (namespace === "media" &&
        (request.method === "POST" ||
          (request.method === "PUT" &&
            (path.endsWith("/logo") || path.endsWith("/profile")))));
    const requestType = request.headers.get("content-type") ?? "";
    if (
      mutating &&
      (request.headers.get("origin") !== origin.origin ||
        request.headers.get("x-binora-request") !== "1" ||
        (multipart
          ? !/^multipart\/form-data;.*boundary=/i.test(requestType)
          : requestType.split(";")[0].trim().toLowerCase() !==
            "application/json"))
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
        "Content-Type": multipart ? requestType : "application/json",
      });
    let body: string | Uint8Array<ArrayBuffer> | undefined;
    if (mutating) {
      try {
        body = await readBody(
          request,
          multipart,
          namespace === "admin" &&
            /^buildings\/[^/]+\/plans\/[^/]+\/editor$/.test(path)
            ? 2 * 1024 * 1024
            : namespace === "admin" &&
                /\/floors\/[0-9]+\/layout(\/(copy|range-preview|range-apply))?$/.test(path)
              ? 512 * 1024
              : namespace === "admin" && path.startsWith("buildings/")
                ? 65536
                : (namespace === "viewer" && path.endsWith("/furniture")) ||
                    (namespace === "admin" &&
                      /\/environment(\/preview)?$/.test(path))
                  ? 65536
                  : 8192,
        );
        if (!multipart) JSON.parse(body as string);
      } catch {
        return fail(
          multipart ? 413 : 400,
          "INVALID_REQUEST",
          multipart ? "Файл слишком большой" : "Некорректный запрос",
        );
      }
    }
    const upstream = await fetch(
      new URL(
        namespace === "publications"
          ? `/${path}`
          : `/${namespace}/${path}${namespace === "messages" && request.method === "GET" ? new URL(request.url).search : ""}`,
        target,
      ),
      {
        method: request.method,
        headers,
        body,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      },
    );
    const response = new NextResponse(
      upstream.status === 204 ? null : await upstream.arrayBuffer(),
      {
        status: upstream.status,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type":
            upstream.headers.get("content-type") === "image/webp"
              ? "image/webp"
              : "application/json",
          "X-Content-Type-Options": "nosniff",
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
