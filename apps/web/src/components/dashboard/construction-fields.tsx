"use client";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
export type ConstructionStatus = "UNDER_CONSTRUCTION" | "COMPLETED" | null;
export type ConstructionData = {
  constructionStatus: ConstructionStatus;
  completionYear: number | null;
};
export function ConstructionSummary({
  constructionStatus,
  completionYear,
}: ConstructionData) {
  return (
    <p className="text-sm text-muted-foreground">
      {constructionStatus === "COMPLETED"
        ? "Готов"
        : constructionStatus === "UNDER_CONSTRUCTION"
          ? "Строится"
          : "Состояние не указано"}
      {completionYear !== null
        ? ` · ${constructionStatus === "COMPLETED" ? "Завершён" : "Плановое завершение"} в ${completionYear} году`
        : ""}
    </p>
  );
}
export function ConstructionFields({
  initial,
  onChange,
}: {
  initial?: ConstructionData;
  onChange?: () => void;
}) {
  const [status, setStatus] = useState(
    initial?.constructionStatus ?? "UNDER_CONSTRUCTION",
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="construction-status">Состояние строительства</Label>
        <Select
          name="constructionStatus"
          value={status}
          required
          onValueChange={(value) => {
            setStatus(value as Exclude<ConstructionStatus, null>);
            onChange?.();
          }}
        >
          <SelectTrigger id="construction-status" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="UNDER_CONSTRUCTION">Строится</SelectItem>
            <SelectItem value="COMPLETED">Готов</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="completion-year">
          {status === "COMPLETED"
            ? "Год завершения"
            : "Плановый год завершения"}
        </Label>
        <Input
          id="completion-year"
          name="completionYear"
          type="number"
          inputMode="numeric"
          min={1900}
          max={status === "COMPLETED" ? new Date().getUTCFullYear() : 2200}
          step={1}
          defaultValue={initial?.completionYear ?? ""}
          placeholder="Например, 2028"
          aria-describedby="completion-year-help"
        />
        <p id="completion-year-help" className="text-xs text-muted-foreground">
          Если год неизвестен, оставьте поле пустым.
        </p>
      </div>
    </div>
  );
}
export function constructionFormData(
  data: Record<string, string>,
): ConstructionData {
  return {
    constructionStatus: data.constructionStatus as ConstructionStatus,
    completionYear: data.completionYear ? Number(data.completionYear) : null,
  };
}
