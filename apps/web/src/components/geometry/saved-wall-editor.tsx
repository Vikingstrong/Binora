"use client";
import { useEffect, useState } from "react";
import { WallEditor, type SavedEditorProject } from "./wall-editor";
export function SavedWallEditor({
  buildingId,
  planId,
}: {
  buildingId: string;
  planId: string;
}) {
  const [data, setData] = useState<SavedEditorProject | null>(null);
  const [error, setError] = useState(false);
  const endpoint = `/api/admin/buildings/${buildingId}/plans/${planId}/editor`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        setData(await response.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [endpoint]);
  if (error)
    return (
      <p role="alert">
        Проект недоступен. Войдите как Owner или Admin компании и откройте
        редактор из списка чертежей.
      </p>
    );
  if (!data) return <p role="status">Загрузка планировки…</p>;
  return (
    <>
      <h2 className="text-xl font-semibold">{data.name}</h2>
      <WallEditor
        key={`${data.id}/${data.revision}`}
        saved={data}
        endpoint={endpoint}
        onReload={setData}
      />
    </>
  );
}
