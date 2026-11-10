"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  parseFurniture,
  type FloorPlanGeometry,
  type PlanFurniture,
} from "@binora/geometry";
import type { ViewerSetting } from "@/components/viewer/courtyard";
import { ApartmentScene } from "@/components/viewer/apartment-scene";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFurnitureTool } from "./use-furniture-tool";
type Layout = {
  revision: number;
  sourcePlanId: string;
  sourceRevision: number;
  personal: boolean;
  sourceChanged: boolean;
  furniture: PlanFurniture[];
};
const codes: Record<string, string> = {
  FURNITURE_CONFLICT:
    "Расстановка уже изменена в другой вкладке. Загрузите сохранённую версию или скачайте свою.",
  FURNITURE_SOURCE_CHANGED:
    "Исходная планировка изменилась. Скачайте свою расстановку и откройте квартиру заново.",
  INVALID_FURNITURE_POSITION:
    "Проверьте положение мебели: предмет пересекает стену или выходит за пол.",
};
async function request(apartmentId: string, input?: object) {
  const r = await fetch(`/api/viewer/apartments/${apartmentId}/furniture`, {
    method: input ? "PUT" : "GET",
    cache: "no-store",
    credentials: "same-origin",
    signal: AbortSignal.timeout(16000),
    headers: input
      ? { "Content-Type": "application/json", "X-Binora-Request": "1" }
      : {},
    body: input ? JSON.stringify(input) : undefined,
  });
  const data = await r.json();
  if (!r.ok)
    throw Error(
      codes[data?.error?.code] ??
        "Не удалось сохранить или загрузить личную расстановку. Попробуйте ещё раз.",
    );
  return { ...data, furniture: parseFurniture(data.furniture) } as Layout;
}
export function PersonalFurnitureScene({
  setting,
  geometry,
  apartmentId,
  sourcePlanId,
  sourceRevision,
  reopen,
}: {
  setting: ViewerSetting;
  geometry: FloorPlanGeometry;
  apartmentId: string;
  sourcePlanId: string;
  sourceRevision: number;
  reopen: () => void;
}) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [items, setItems] = useState<readonly PlanFurniture[]>(
    geometry.furniture ?? [],
  );
  const [editing, setEditing] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [past, setPast] = useState<(readonly PlanFurniture[])[]>([]),
    [future, setFuture] = useState<(readonly PlanFurniture[])[]>([]);
  const busy = useRef(false),
    alive = useRef(true);
  const dirty =
    layout !== null &&
    JSON.stringify(items) !== JSON.stringify(layout.furniture);
  const sourceStale =
    layout !== null &&
    (layout.sourcePlanId !== sourcePlanId ||
      layout.sourceRevision !== sourceRevision);
  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    request(apartmentId)
      .then((data) => {
        if (!cancelled) {
          setLayout(data);
          setItems(data.furniture);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
      alive.current = false;
    };
  }, [apartmentId]);

  function commit(next: readonly PlanFurniture[]) {
    if (JSON.stringify(next) === JSON.stringify(items)) return true;
    setPast([...past.slice(-99), items]);
    setFuture([]);
    setItems(next);
    setMessage("");
    return true;
  }
  const plan = useMemo(
    () => ({ ...geometry, furniture: items }),
    [geometry, items],
  );
  const tool = useFurnitureTool(
    plan,
    editing && !!layout && !sourceStale,
    commit,
    true,
    true,
  );
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty || tool.pending) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, tool.pending]);
  function reopenSafe() {
    if (pending) return;
    if (
      (dirty || tool.pending) &&
      !window.confirm(
        "Открыть квартиру заново? Несохранённая расстановка будет потеряна.",
      )
    )
      return;
    reopen();
  }
  async function save() {
    if (busy.current || !layout || tool.pending || sourceStale) return;
    busy.current = true;
    setPending(true);
    setError("");
    setMessage("");
    const snapshot = [...items];
    try {
      const next = await request(apartmentId, {
        revision: layout.revision,
        sourcePlanId,
        sourceRevision,
        furniture: snapshot,
      });
      if (alive.current) {
        setLayout(next);
        setMessage("Личная расстановка сохранена в аккаунте.");
      }
    } catch (e) {
      // An uncertain response can be resolved only by a read of identical saved content.
      try {
        const current = await request(apartmentId);
        if (
          JSON.stringify(current.furniture) === JSON.stringify(snapshot) &&
          current.sourcePlanId === sourcePlanId &&
          current.sourceRevision === sourceRevision
        ) {
          if (alive.current) {
            setLayout(current);
            setMessage("Личная расстановка сохранена в аккаунте.");
          }
          return;
        }
      } catch {}
      if (alive.current)
        setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      busy.current = false;
      if (alive.current) setPending(false);
    }
  }
  async function reload() {
    if (busy.current) return;
    if (
      dirty &&
      !window.confirm(
        "Загрузить сохранённую расстановку? Несохранённые изменения будут потеряны.",
      )
    )
      return;
    busy.current = true;
    setPending(true);
    try {
      const data = await request(apartmentId);
      if (alive.current) {
        setLayout(data);
        setItems(data.furniture);
        setPast([]);
        setFuture([]);
        tool.cancel();
        setError("");
      }
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      busy.current = false;
      if (alive.current) setPending(false);
    }
  }
  function history(redo: boolean) {
    if (tool.pending) {
      tool.cancel();
      return;
    }
    const source = redo ? future : past,
      next = source.at(-1);
    if (!next) return;
    if (redo) {
      setFuture(source.slice(0, -1));
      setPast([...past, items]);
    } else {
      setPast(source.slice(0, -1));
      setFuture([...future, items]);
    }
    setItems(next);
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              version: 1,
              apartmentId,
              sourcePlanId,
              sourceRevision,
              furniture: items,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "binora-furniture.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const toolbar = (
    <Button
      variant={editing ? "default" : "outline"}
      disabled={!layout || sourceStale}
      aria-pressed={editing}
      onClick={() => {
        if (
          tool.pending &&
          !window.confirm("Отменить незавершённую установку?")
        )
          return;
        tool.cancel();
        setEditing(!editing);
      }}
    >
      Мебель
    </Button>
  );
  const historyActions = (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        disabled={!past.length && !tool.pending}
        onClick={() => history(false)}
      >
        Отменить
      </Button>
      <Button
        variant="outline"
        disabled={!future.length || tool.pending}
        onClick={() => history(true)}
      >
        Повторить
      </Button>
      <Button
        variant="outline"
        onClick={() => {
          if (
            window.confirm(
              "Вернуть исходную обстановку администратора? Это можно отменить.",
            )
          ) {
            tool.cancel();
            commit([...(geometry.furniture ?? [])]);
          }
        }}
      >
        Исходная обстановка
      </Button>
    </div>
  );
  const panel = editing && tool.panel;
  const status = (
    <>
      <p className="text-xs text-muted-foreground">
        Размеры приблизительные. Перед покупкой мебели нужны замеры на месте.
      </p>
      {!layout && !error && <p role="status">Загружаем личную расстановку…</p>}
      {(sourceStale || layout?.sourceChanged) && (
        <p role="status">
          Администратор изменил исходную планировку. Ваша мебель сохранена
          отдельно; проверьте её положение.
          {sourceStale && (
            <Button variant="outline" onClick={reopenSafe}>
              Открыть квартиру заново
            </Button>
          )}
        </p>
      )}
      {error && (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{error}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => void reload()}
            >
              Загрузить сохранённую версию
            </Button>
            <Button variant="outline" onClick={download}>
              Скачать мою расстановку
            </Button>
            <Button variant="outline" onClick={reopenSafe}>
              Открыть квартиру заново
            </Button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
          {dirty ? " Есть новые несохранённые изменения." : ""}
        </p>
      )}
    </>
  );
  return (
    <div className="space-y-3">
      <ApartmentScene
        setting={setting}
        geometry={plan}
        startExpanded
        quickSave={
          <Button
            className="pointer-events-auto"
            size="icon"
            variant="outline"
            aria-label={
              pending
                ? "Сохраняем…"
                : dirty
                  ? "Сохранить расстановку"
                  : "Сохранено"
            }
            title={dirty ? "Сохранить расстановку" : "Сохранено"}
            disabled={!dirty || pending || tool.pending || sourceStale}
            onClick={() => void save()}
          >
            <Save aria-hidden="true" />
          </Button>
        }
        workspaceStatus={status}
        workspaceAlert={Boolean(error || sourceStale || layout?.sourceChanged)}
        saveState={
          !layout
            ? "Загрузка…"
            : pending
              ? "Сохраняем…"
              : dirty
                ? "Есть изменения"
                : "Сохранено"
        }
        workspaceToolbar={
          <>
            {historyActions}
            <Button
              disabled={!dirty || pending || tool.pending || sourceStale}
              onClick={() => void save()}
            >
              {pending ? "Сохраняем…" : "Сохранить расстановку"}
            </Button>
          </>
        }
        onLeaveFurniture={() => {
          if (
            tool.pending &&
            !window.confirm(
              "Отменить незавершённую установку и перейти к прогулке?",
            )
          )
            return false;
          tool.cancel();
          setEditing(false);
          return true;
        }}
        furnitureInteraction={tool.interaction}
        furnitureToolbar={toolbar}
        furniturePanel={panel}
      />
    </div>
  );
}
