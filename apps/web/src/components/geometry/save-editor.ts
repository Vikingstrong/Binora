import type { SavedEditorProject } from "./wall-editor";
import type { FloorPlanGeometry } from "@binora/geometry";
type Payload = {
  revision: number;
  geometry: FloorPlanGeometry;
  calibration: SavedEditorProject["calibration"];
};
export function sameEditorContent(
  a: Pick<SavedEditorProject, "geometry" | "calibration">,
  b: Pick<SavedEditorProject, "geometry" | "calibration">,
) {
  const snapshot = (p: typeof a) =>
    JSON.stringify(
      {
        geometry: p.geometry,
        calibration: p.calibration
          ? {
              ...p.calibration,
              x: p.calibration.x ?? 0,
              z: p.calibration.z ?? 0,
            }
          : null,
      },
      (_key, v: unknown) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(
              Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
            )
          : v,
    );
  return snapshot(a) === snapshot(b);
}
export async function saveEditor(
  endpoint: string,
  payload: Payload,
  request: typeof fetch = fetch,
): Promise<{ kind: "saved" | "conflict"; project: SavedEditorProject }> {
  const response = await request(endpoint, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Binora-Request": "1" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 409) {
    const latest = await request(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (!latest.ok)
      throw Error(
        "Не удалось прочитать актуальную версию после конфликта. Локальная работа сохранена на странице; скачайте JSON и повторите.",
      );
    const project: SavedEditorProject = await latest.json();
    return {
      kind: sameEditorContent(project, payload) ? "saved" : "conflict",
      project,
    };
  }
  if (!response.ok)
    throw Error(
      response.status === 400
        ? "Сервер отклонил геометрию или калибровку. Проверьте контур и размеры."
        : "Не удалось сохранить. Проверьте соединение, вход и права доступа.",
    );
  return { kind: "saved", project: await response.json() };
}
