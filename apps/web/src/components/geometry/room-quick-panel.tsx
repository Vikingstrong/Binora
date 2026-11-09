"use client";
import { useState } from "react";
import {
  roomArea,
  type FloorPlanGeometry,
  type PlanRoom,
} from "@binora/geometry";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { roomCalibration, areaDifference } from "./room-calibration";

export function RoomQuickPanel({
  plan,
  room,
  saveArea,
  applyScale,
  close,
  dimensions,
  toggleDimensions,
  measuring,
  measure,
}: {
  plan: FloorPlanGeometry;
  room: PlanRoom;
  saveArea: (area?: number) => boolean;
  applyScale: (factor: number) => boolean;
  close: () => void;
  dimensions: boolean;
  toggleDimensions: () => void;
  measuring: boolean;
  measure: () => void;
}) {
  const [proposal, setProposal] = useState<string | null>(null);
  const [error, setError] = useState("");
  const snapshot = JSON.stringify(plan);
  const calibration = roomCalibration(plan);
  const preview = proposal === snapshot ? calibration : null;
  return (
    <section
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
      aria-label={`Параметры комнаты ${room.name}`}
      className="z-10 space-y-3 rounded-lg border bg-card p-3 text-card-foreground shadow-sm lg:absolute lg:right-3 lg:top-3 lg:max-h-[calc(55vh-1.5rem)] lg:w-80 lg:overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 break-words font-semibold">{room.name}</p>
        <Button
          variant="ghost"
          size="sm"
          onClick={close}
          aria-label="Закрыть параметры комнаты"
        >
          Закрыть
        </Button>
      </div>
      <p className="text-sm">
        {room.review
          ? "Проверьте границы комнаты"
          : `По модели: ${roomArea(room.outline).toFixed(2)} м²`}
      </p>
      <form
        key={`${room.id}-${room.referenceArea}`}
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get("area"))
            .trim()
            .replace(",", ".");
          const area = value ? Number(value) : undefined;
          if (
            area !== undefined &&
            (!Number.isFinite(area) || area <= 0 || area > 400000000)
          ) {
            setError("Введите положительную площадь в м²");
            return;
          }
          if (saveArea(area)) {
            setError("");
            setProposal(null);
          }
        }}
      >
        <label className="block space-y-1 text-sm">
          Площадь на чертеже, м²
          <Input
            name="area"
            inputMode="decimal"
            defaultValue={room.referenceArea ?? ""}
            placeholder="Например, 12,5"
          />
        </label>
        <Button type="submit" variant="outline" className="w-full">
          Сохранить площадь
        </Button>
        <p className="text-xs text-muted-foreground">
          Ввод площади не меняет размеры. Пустое поле убирает значение.
        </p>
      </form>
      {!room.review && room.referenceArea !== undefined && (
        <p className="text-sm">
          Расхождение:{" "}
          {areaDifference(roomArea(room.outline), room.referenceArea)}
        </p>
      )}
      <Button
        className="w-full"
        disabled={!calibration}
        onClick={() => {
          setProposal(snapshot);
          setError("");
        }}
      >
        Подобрать масштаб квартиры
      </Button>
      {!calibration && (
        <p className="text-xs text-muted-foreground">
          Сохраните площадь хотя бы одной комнаты с проверенными границами.
        </p>
      )}
      {preview && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">Изменится вся квартира</p>
          <p className="text-sm">
            Комнат для подбора: {preview.included}. Линейные размеры ×
            {preview.factor.toFixed(4)}. Толщина стен и подложка изменятся
            вместе с планом, высоты сохранятся.
          </p>
          <ul className="space-y-2 text-sm">
            {(plan.rooms ?? []).map((r) => (
              <li key={r.id} className="break-words">
                <span className="font-medium">{r.name}</span>:{" "}
                {r.review ? (
                  "проверьте границы; не участвует в подборе"
                ) : (
                  <>
                    {roomArea(r.outline).toFixed(2)} →{" "}
                    {(roomArea(r.outline) * preview.factor ** 2).toFixed(2)} м²
                    {r.referenceArea !== undefined && (
                      <span className="block text-muted-foreground">
                        На чертеже {r.referenceArea.toFixed(2)} м²; после:{" "}
                        {areaDifference(
                          roomArea(r.outline) * preview.factor ** 2,
                          r.referenceArea,
                        )}
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Единый масштаб не устраняет различия формы или разметки. Проверьте
            расхождения перед применением.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (applyScale(preview.factor)) {
                  setProposal(null);
                  setError("");
                } else
                  setError(
                    "Масштаб не применён. Проверьте сообщение редактора.",
                  );
              }}
            >
              Применить
            </Button>
            <Button variant="outline" onClick={() => setProposal(null)}>
              Отмена
            </Button>
          </div>
        </div>
      )}
      <div className="space-y-2 border-t pt-3">
        <Button
          variant="outline"
          className="w-full"
          disabled={!!room.review}
          aria-pressed={dimensions}
          onClick={toggleDimensions}
        >
          {dimensions
            ? "Скрыть внутренние размеры"
            : "Показать внутренние размеры"}
        </Button>
        {dimensions && (
          <>
            <Button
              variant="outline"
              className="w-full"
              aria-pressed={measuring}
              onClick={measure}
            >
              Измерить между стенами
            </Button>
            <p className="text-xs text-muted-foreground">
              {measuring
                ? "Нажмите внутри выбранной комнаты возле нужной стены. Покажем расстояние поперёк комнаты перпендикулярно этой стене."
                : "Линии на плане показывают расстояния между поверхностями стен. Для сложной комнаты выберите место измерения."}
            </p>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
