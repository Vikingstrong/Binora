"use client";
import { useEffect, useState } from "react";
import { dashboardRequest as request } from "./request";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
type Settings = {
  companyIds: string[];
  companies: { id: string; name: string }[];
};
export function HomepageCompanies() {
  const [data, setData] = useState<Settings | null>(null),
    [ids, setIds] = useState<string[]>(["", "", ""]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    request("owner/homepage")
      .then((result) => {
        if (active) {
          const d = result as Settings;
          setData(d);
          setIds([0, 1, 2].map((i) => d.companyIds[i] ?? ""));
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
      <h2>Компании на главной</h2>
      <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
        Выберите до трёх опубликованных компаний с опубликованными ЖК. Порядок
        полей — порядок карточек. Если ничего не выбрано, показывается запасная
        подборка, обновляемая раз в день.
      </p>
      {error && (
        <div role="alert" className="space-y-3">
          <p>{error}</p>
          {!data && (
            <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
              Повторить
            </Button>
          )}
        </div>
      )}
      {!data && !error && <p role="status">Загружаем компании…</p>}
      {data && (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pending) return;
            setPending(true);
            setError("");
            setNotice("");
            try {
              const result = (await request("owner/homepage", "PUT", {
                companyIds: ids.filter(Boolean),
              })) as Settings;
              setData(result);
              setIds([0, 1, 2].map((i) => result.companyIds[i] ?? ""));
              setNotice("Подборка на главной сохранена.");
            } catch (e) {
              setError(e instanceof Error ? e.message : "Не удалось сохранить");
            } finally {
              setPending(false);
            }
          }}
        >
          <fieldset
            disabled={pending}
            className="grid min-w-0 gap-4 sm:grid-cols-3"
          >
            {ids.map((id, i) => (
              <div key={i} className="min-w-0 space-y-2">
                <Label htmlFor={`home-company-${i}`}>Компания {i + 1}</Label>
                <select
                  id={`home-company-${i}`}
                  className="h-11 w-full min-w-0 rounded-lg border border-input bg-field px-3"
                  value={id}
                  onChange={(e) => {
                    setIds((prev) =>
                      prev.map((v, n) => (n === i ? e.target.value : v)),
                    );
                    setNotice("");
                  }}
                >
                  <option value="">Не выбрана</option>
                  {id && !data.companies.some((c) => c.id === id) && (
                    <option value={id}>
                      Недоступна — уберите или замените
                    </option>
                  )}
                  {data.companies.map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={ids.some((v, n) => n !== i && v === c.id)}
                    >
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={i === 0}
                    onClick={() =>
                      setIds((prev) => {
                        const next = [...prev];
                        [next[i - 1], next[i]] = [next[i], next[i - 1]];
                        return next;
                      })
                    }
                  >
                    Выше
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={i === 2}
                    onClick={() =>
                      setIds((prev) => {
                        const next = [...prev];
                        [next[i + 1], next[i]] = [next[i], next[i + 1]];
                        return next;
                      })
                    }
                  >
                    Ниже
                  </Button>
                </div>
              </div>
            ))}
          </fieldset>
          <p role="status" className="text-sm">
            {notice}
          </p>
          <Button disabled={pending} aria-busy={pending}>
            {pending ? "Сохраняем…" : "Сохранить подборку"}
          </Button>
        </form>
      )}
    </section>
  );
}
