"use client";
import { DimensionsNotice } from "./dimensions-notice";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { parseGeometry, type FloorPlanGeometry } from "@binora/geometry";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
const PersonalFurnitureScene = dynamic(() => import("@/components/furniture/personal-furniture-scene").then(m => m.PersonalFurnitureScene), {ssr:false,loading:()=> <p role="status">Подготовка 3D и мебели…</p>});
type Access = { apartmentId: string; available: boolean; active: boolean; balance: number; expiresAt: string | null; cost: number };
type Scene = { sourcePlanId:string; sourceRevision:number; geometry: FloorPlanGeometry; expiresAt: string; number: string };
class RequestError extends Error { constructor(readonly status: number, message: string) { super(message); } }
async function viewerRequest(id: string, action: string, signal?: AbortSignal) {
  const post = action === "unlock";
  const response = await fetch(`/api/viewer/apartments/${id}/${action}`, { method: post ? "POST" : "GET", credentials: "same-origin", cache: "no-store", headers: post ? { "Content-Type": "application/json", "X-Binora-Request": "1" } : {}, body: post ? "{}" : undefined, signal: signal ?? AbortSignal.timeout(16000) });
  const data = await response.json();
  if (!response.ok) throw new RequestError(response.status, data?.error?.message ?? "Не удалось загрузить просмотр");
  return data;
}
function webglAvailable() {
  const canvas = document.createElement("canvas");
  try { const gl = canvas.getContext("webgl2"); if (!gl) return false; gl.getExtension("WEBGL_lose_context")?.loseContext(); return true; } catch { return false; }
}
export function ApartmentViewer({ apartmentId }: { apartmentId: string }) {
  const { state, reload } = useAuth();
  const userId = state.user?.id;
  const [access, setAccess] = useState<Access | null>(null);
  const [loadedUser, setLoadedUser] = useState<string | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expired, setExpired] = useState(false);
  const busy = useRef(false);
  const session = useRef(0);
  useEffect(() => {
    const generation = ++session.current;
    const controller = new AbortController();
    // Fetching never unlocks or spends a view, including when retried or remounted.
    Promise.resolve().then(async () => {
      setLoadedUser(null); setAccess(null); setScene(null); setExpired(false); setError("");
      if (state.status !== "authenticated") return;
      if (!webglAvailable()) throw Error("Браузер не поддерживает WebGL 2. Просмотр не списан. Попробуйте другой браузер или устройство.");
      const data: Access = await viewerRequest(apartmentId, "access", controller.signal);
      if (generation === session.current && !controller.signal.aborted) { setAccess(data); setLoadedUser(userId ?? null); }
    }).catch(cause => { if (!controller.signal.aborted && generation === session.current) setError(cause instanceof Error ? cause.message : "Не удалось загрузить доступ"); });
    return () => { session.current = generation + 1; controller.abort(); };
  }, [apartmentId, state.status, userId, attempt]);
  useEffect(() => {
    if (!scene) return;
    const check = () => { if (Date.parse(scene.expiresAt) <= Date.now()) { setExpired(true); setScene(null); } };
    const timer = window.setInterval(check, 1000);
    const visible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", visible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [scene]);
  async function open(unlock: boolean) {
    if (busy.current || state.status !== "authenticated" || !userId || loadedUser !== userId) return;
    busy.current = true; setPending(true); setError("");
    const generation = session.current;
    try {
      if (unlock) {
        const result: Access = await viewerRequest(apartmentId, "unlock");
        if (generation !== session.current) return;
        setAccess(result);
        // No automatic second POST, even if geometry loading or rendering fails below.
      }
      const result = await viewerRequest(apartmentId, "geometry");
      const geometry = parseGeometry(result.geometry);
      if (generation === session.current) { setScene({ geometry, sourcePlanId:result.sourcePlanId,sourceRevision:result.sourceRevision, expiresAt: result.expiresAt, number: result.number }); setExpired(false); }
    } catch (cause) {
      if (generation !== session.current) return;
      setError(cause instanceof Error ? cause.message : "Просмотр недоступен");
      if (cause instanceof RequestError && cause.status === 401) void reload();
      // Refresh the grant after an ambiguous network error; GET cannot spend a view.
      try { const status: Access = await viewerRequest(apartmentId, "access"); if (generation === session.current) setAccess(status); } catch { /* Keep the original error. */ }
    } finally { busy.current = false; setPending(false); if (unlock) void reload(); }
  }
  const href = `/apartments/${apartmentId}`;
  const authenticated = state.status === "authenticated";
  const currentUserLoaded = loadedUser === userId;
  return <div className="space-y-5">
    <Link className="text-link underline" href={href}>Вернуться к квартире</Link>
    {state.status === "loading" && <p role="status">Проверяем вход…</p>}
    {state.status === "guest" && <div className="space-y-3"><p>Войдите, чтобы открыть 3D. До подтверждения просмотр не списывается.</p><Button asChild><Link href={`/login?next=${encodeURIComponent(`${href}/3d`)}`}>Войти или зарегистрироваться</Link></Button></div>}
    {state.status === "unavailable" && <p role="alert">Не удалось проверить аккаунт. <Button variant="outline" onClick={() => void reload()}>Повторить проверку входа</Button></p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {expired && <p role="status">Срок доступа закончился. Обновите состояние, чтобы подтвердить новое открытие.</p>}
    {authenticated && (!scene || !currentUserLoaded) && <>
      {(!access || !currentUserLoaded) && !error && <p role="status">Проверяем доступ к планировке…</p>}
      {access && currentUserLoaded && <div className="space-y-3 rounded-xl border bg-card p-5">
        <p>Доступно просмотров: <strong>{access.balance}</strong></p>
        {!access.available ? <p>Для квартиры пока нет доступной 3D-планировки. Списания не будет.</p> : access.active && !expired ? <><p>Доступ действует до {new Date(access.expiresAt!).toLocaleString("ru-RU")}. Повторное открытие бесплатно.</p><Button disabled={pending} onClick={() => void open(false)}>{pending ? "Загружаем…" : "Открыть 3D бесплатно"}</Button></> : <>
          <p>Открытие стоит <strong>1 просмотр</strong> и даёт доступ к этой квартире на 168 часов. Повторные открытия в этот срок бесплатны.</p>
          {access.balance > 0 ? <Button disabled={pending || expired} onClick={() => void open(true)}>{pending ? "Открываем…" : "Подтвердить: списать 1 просмотр"}</Button> : <p>Недостаточно просмотров. Действующие доступы к другим квартирам продолжают работать.</p>}
        </>}
      </div>}
      <Button variant="outline" disabled={pending} onClick={() => setAttempt(v => v + 1)}>Обновить состояние</Button>
    </>}
    {authenticated && currentUserLoaded && scene && !expired && <>
      <p className="text-sm text-muted-foreground">Квартира {scene.number}. Доступ до {new Date(scene.expiresAt).toLocaleString("ru-RU")}.</p>
      <DimensionsNotice />
      <PersonalFurnitureScene key={`${userId}-${apartmentId}-${scene.sourcePlanId}-${scene.sourceRevision}`} geometry={scene.geometry} apartmentId={apartmentId} sourcePlanId={scene.sourcePlanId} sourceRevision={scene.sourceRevision} reopen={()=>void open(false)}/>
    </>}
  </div>;
}
