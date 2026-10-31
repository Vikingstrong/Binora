export async function dashboardRequest(
  path: string,
  method = "GET",
  data?: unknown,
) {
  const response = await fetch(`/api/${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers:
      method === "GET"
        ? {}
        : { "Content-Type": "application/json", "X-Binora-Request": "1" },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(16000),
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok)
    throw new Error(
      result?.error?.message ??
        "Не удалось загрузить данные. Повторите попытку.",
    );
  return result;
}
