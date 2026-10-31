"use client";
import { useEffect, useState } from "react";
import { dashboardRequest } from "./request";
export function useResource<T>(paths: string[]) {
  const key = JSON.stringify(paths);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const requests = JSON.parse(key) as string[];
    void Promise.all(requests.map((path) => dashboardRequest(path)))
      .then((values) => {
        if (active) setData(values as T);
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Не удалось загрузить данные",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [key, attempt]);
  const retry = () => {
    setError("");
    setLoading(true);
    setAttempt((n) => n + 1);
  };
  return { data, error, loading, retry };
}
