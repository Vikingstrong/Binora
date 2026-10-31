"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { Project } from "../auth/property-form";
import {
  ConstructionFields,
  constructionFormData,
} from "./construction-fields";
import { dashboardRequest } from "./request";
export function ConstructionEditor({
  item,
  onSaved,
}: {
  item: Project;
  onSaved: (item: Project) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = constructionFormData(
      Object.fromEntries(new FormData(event.currentTarget)) as Record<
        string,
        string
      >,
    );
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = (await dashboardRequest(
        `admin/projects/${item.id}/construction`,
        "PUT",
        data,
      )) as Project;
      onSaved(result);
      setMessage("Состояние строительства сохранено.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
      <h2 className="text-xl">Состояние строительства</h2>
      <form
        onSubmit={submit}
        onChange={() => setMessage("")}
        className="space-y-4"
      >
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          <ConstructionFields
            key={revision}
            initial={item}
            onChange={() => setMessage("")}
          />
          <p
            role="alert"
            tabIndex={-1}
            ref={(node) => {
              if (error) node?.focus();
            }}
            className="text-sm text-destructive"
          >
            {error}
          </p>
          <p role="status" className="text-sm">
            {message}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button aria-busy={pending}>
              {pending ? "Сохраняем…" : "Сохранить состояние"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRevision((n) => n + 1);
                setError("");
                setMessage("");
              }}
            >
              Отменить изменения
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
