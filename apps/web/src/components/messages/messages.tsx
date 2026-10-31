"use client";
import Link from "next/link";
import {
  useCallback,
  useId,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ManagementPanel } from "../auth/management-panel";
type Conversation = {
  buyerLabel: string;
  id: string;
  apartmentId: string;
  apartment: string;
  project: string;
  company: string;
  view: "buyer" | "assigned" | "queue";
  assigned: boolean;
  updatedAt: string;
};
type Message = {
  id: string;
  side: "BUYER" | "ADMIN";
  text: string;
  createdAt: string;
};
type Thread = {
  conversation: Conversation;
  messages: Message[];
  hasMore: boolean;
};
class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
async function request(path: string, body?: unknown) {
  const r = await fetch(`/api/messages/${path}`, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers:
      body === undefined
        ? {}
        : { "Content-Type": "application/json", "X-Binora-Request": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  let data;
  try {
    data = await r.json();
  } catch {
    throw new RequestError(
      "Сервис временно недоступен. Повторите попытку.",
      r.status,
    );
  }
  if (!r.ok)
    throw new RequestError(
      data?.error?.message ?? "Не удалось загрузить сообщения",
      r.status,
    );
  return data;
}
function usePolling(refresh: () => Promise<void>) {
  useEffect(() => {
    let active = true;
    const tick = () => {
      if (active && document.visibilityState === "visible") void refresh();
    };
    tick();
    const timer = setInterval(tick, 10000);
    window.addEventListener("focus", tick);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [refresh]);
}
function Composer({
  send,
  busy,
}: {
  send: (text: string, clientId: string) => Promise<void>;
  busy: boolean;
}) {
  const inputId = useId();
  const [text, setText] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const key = useRef<{ text: string; id: string } | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending || busy || !text.trim()) return;
    const draft = text.trim();
    if (key.current?.text !== draft)
      key.current = { text: draft, id: crypto.randomUUID() };
    setPending(true);
    setError("");
    try {
      await send(draft, key.current.id);
      setText("");
      key.current = null;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось отправить сообщение",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3 border-t pt-5">
      <Label htmlFor={inputId}>Сообщение</Label>
      <Textarea
        id={inputId}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={2000}
        rows={4}
        required
        disabled={pending || busy}
        placeholder="Задайте вопрос о квартире"
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {text.length}/2000
        </span>
        <Button disabled={pending || busy || !text.trim()} aria-busy={pending}>
          {pending ? "Отправляем…" : "Отправить"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
function Inbox() {
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Conversation[]>([]),
    [error, setError] = useState(""),
    [loaded, setLoaded] = useState(false),
    [more, setMore] = useState(false),
    [pending, setPending] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const page = await request(`inbox?offset=${offset}`);
      setItems(page.items);
      setMore(page.hasMore);
      setLoaded(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить");
    }
  }, [offset]);
  usePolling(refresh);
  const router = useRouter();
  async function claim(c: Conversation) {
    if (pending) return;
    setPending(true);
    try {
      await request(`${c.id}/claim`, {});
      router.push(`/messages/${c.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось взять переписку");
      await refresh();
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-5">
      <h1>Сообщения</h1>
      <p className="text-muted-foreground">
        Вопросы по квартирам и ответы застройщика. Новое обращение можно начать
        со страницы квартиры.
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!loaded && !error && <p role="status">Загружаем переписки…</p>}
      {loaded && !items.length && <p>Переписок пока нет.</p>}
      <div className="divide-y rounded-xl border bg-card">
        {items.map((c) => (
          <article key={c.id} className="space-y-3 p-5 sm:p-6">
            <p className="text-xs text-muted-foreground">
              {c.view === "queue"
                ? "Новое обращение · ожидает администратора"
                : c.view === "assigned"
                  ? "Вы отвечаете покупателю"
                  : "Ваша переписка"}
            </p>
            <h2 className="text-lg">
              {c.project} · {c.apartment}
            </h2>
            <p className="text-sm text-muted-foreground">{c.company}</p>
            <time
              className="block text-xs text-muted-foreground"
              dateTime={c.updatedAt}
            >
              Обновлено:{" "}
              {new Date(c.updatedAt).toLocaleString("ru-RU", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </time>
            {c.view === "queue" ? (
              <Button disabled={pending} onClick={() => void claim(c)}>
                Взять переписку
              </Button>
            ) : (
              <Button variant="outline" asChild>
                <Link href={`/messages/${c.id}`}>Открыть переписку</Link>
              </Button>
            )}
          </article>
        ))}
      </div>
      <div className="flex gap-3">
        {offset > 0 && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => setOffset((n) => Math.max(0, n - 50))}
          >
            Предыдущие
          </Button>
        )}
        {more && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => setOffset((n) => n + 50)}
          >
            Следующие
          </Button>
        )}
        <Button variant="ghost" onClick={() => void refresh()}>
          Обновить
        </Button>
      </div>
    </div>
  );
}
function NewConversation({ apartmentId }: { apartmentId: string }) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void request(`apartments/${apartmentId}`)
      .then((c) => {
        if (!active) return;
        if (c.conversation) router.replace(`/messages/${c.conversation.id}`);
        else setChecked(true);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [apartmentId, router, attempt]);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/messages" className="text-link underline">
        Все сообщения
      </Link>
      <h1>Вопрос по квартире</h1>
      <Link href={`/apartments/${apartmentId}`} className="text-link underline">
        Открыть квартиру
      </Link>
      <p className="text-muted-foreground">
        Напишите застройщику. Первый свободный администратор возьмёт обращение и
        продолжит с вами переписку.
      </p>
      {error ? (
        <div className="space-y-3">
          <p role="alert">{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setAttempt((n) => n + 1);
            }}
          >
            Повторить
          </Button>
        </div>
      ) : !checked ? (
        <p role="status">Проверяем переписку…</p>
      ) : (
        <Composer
          busy={false}
          send={async (text, clientId) => {
            const c = await request(`apartments/${apartmentId}`, {
              text,
              clientId,
            });
            router.replace(`/messages/${c.id}`);
          }}
        />
      )}
    </div>
  );
}
function Chat({ id }: { id: string }) {
  const [thread, setThread] = useState<Thread | null>(null),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [recipients, setRecipients] = useState<
      { id: string; email: string }[] | null
    >(null),
    [target, setTarget] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const refresh = useCallback(async () => {
    try {
      const data = await request(id);
      if (mounted.current) {
        setThread((previous) => {
          if (
            !previous ||
            !data.messages.some((m: Message) =>
              previous.messages.some((p) => p.id === m.id),
            )
          )
            return data;
          const merged = [...previous.messages, ...data.messages].filter(
            (m, i, all) => all.findIndex((p) => p.id === m.id) === i,
          );
          return { ...data, messages: merged, hasMore: previous.hasMore };
        });
        setError("");
      }
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof RequestError && [401, 403, 404].includes(e.status)) {
        setThread(null);
        setRecipients(null);
      }
      setError(e instanceof Error ? e.message : "Не удалось загрузить");
    }
  }, [id]);
  usePolling(refresh);
  const router = useRouter();
  const conversation = thread?.conversation;
  const messages = [...(thread?.messages ?? [])]
    .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i)
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/messages" className="text-link underline">
        Все сообщения
      </Link>
      <h1>Переписка</h1>
      {error && (
        <div role="alert" className="space-y-3">
          <p>{error}</p>
          <Button variant="outline" onClick={() => void refresh()}>
            Обновить
          </Button>
        </div>
      )}
      {!thread && !error && <p role="status">Загружаем переписку…</p>}
      {conversation && (
        <>
          <header className="space-y-2 rounded-xl border bg-card p-5">
            <h2 className="text-xl">
              {conversation.project} · {conversation.apartment}
            </h2>
            <p className="text-sm text-muted-foreground">
              {conversation.company}
            </p>
            <Link
              className="text-link underline"
              href={`/apartments/${conversation.apartmentId}`}
            >
              Посмотреть квартиру
            </Link>
            <p className="text-sm text-muted-foreground">
              {conversation.view === "assigned"
                ? "Вы — ответственный администратор."
                : conversation.assigned
                  ? "Администратор принял обращение."
                  : "Обращение ожидает свободного администратора."}
            </p>
            {conversation.view === "assigned" && (
              <Button
                variant="outline"
                disabled={pending}
                onClick={async () => {
                  setPending(true);
                  try {
                    setRecipients(await request(`${id}/recipients`));
                    setTarget("");
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : "Не удалось загрузить",
                    );
                  } finally {
                    setPending(false);
                  }
                }}
              >
                Передать переписку
              </Button>
            )}
          </header>
          {(thread?.hasMore ?? false) && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={async () => {
                setPending(true);
                try {
                  const page = await request(`${id}?before=${messages[0].id}`);
                  setThread((prev) =>
                    prev
                      ? {
                          ...prev,
                          messages: [...page.messages, ...prev.messages],
                          hasMore: page.hasMore,
                        }
                      : prev,
                  );
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Не удалось загрузить",
                  );
                } finally {
                  setPending(false);
                }
              }}
            >
              Более ранние сообщения
            </Button>
          )}
          <ol aria-label="История переписки" className="space-y-4">
            {messages.map((m) => {
              const mine =
                conversation.view === "buyer"
                  ? m.side === "BUYER"
                  : m.side === "ADMIN";
              return (
                <li
                  key={m.id}
                  className={`max-w-[92%] rounded-xl border p-4 ${mine ? "ml-auto bg-primary-muted text-primary-muted-foreground" : "mr-auto bg-card"}`}
                >
                  <p className="mb-2 text-xs font-semibold">
                    {m.side === "BUYER"
                      ? conversation.buyerLabel
                      : "Администратор застройщика"}
                  </p>
                  <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {m.text}
                  </p>
                  <time
                    dateTime={m.createdAt}
                    className="mt-2 block text-xs opacity-75"
                  >
                    {new Date(m.createdAt).toLocaleString("ru-RU", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </time>
                </li>
              );
            })}
          </ol>
          <Composer
            busy={pending}
            send={async (text, clientId) => {
              await request(`${id}/send`, { text, clientId });
              await refresh();
            }}
          />
        </>
      )}
      {recipients && (
        <ManagementPanel
          title="Передать переписку"
          description="Новый администратор получит историю и право отвечать. После передачи вы потеряете доступ к этой переписке."
          close={() => setRecipients(null)}
        >
          {({ setBusy }) => (
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!target) return;
                setBusy(true);
                setPending(true);
                try {
                  await request(`${id}/transfer`, { adminId: target });
                  router.replace("/messages");
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Не удалось передать",
                  );
                  setRecipients(null);
                } finally {
                  setBusy(false);
                  setPending(false);
                }
              }}
            >
              {recipients.length ? (
                <>
                  <Label htmlFor="transfer-admin">Администратор компании</Label>
                  <select
                    id="transfer-admin"
                    required
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    disabled={pending}
                    className="h-11 w-full rounded-lg border border-input bg-field px-3"
                  >
                    <option value="">Выберите администратора</option>
                    {recipients.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.email}
                      </option>
                    ))}
                  </select>
                  <Button disabled={!target || pending}>
                    Подтвердить передачу
                  </Button>
                </>
              ) : (
                <p>Других активных администраторов в компании нет.</p>
              )}
              <Button
                variant="outline"
                type="button"
                disabled={pending}
                onClick={() => setRecipients(null)}
              >
                Отмена
              </Button>
            </form>
          )}
        </ManagementPanel>
      )}
    </div>
  );
}
function ChooseApartment({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<
      {
        id: string;
        number: string;
        rooms: number;
        area: string;
        floor: number;
        status: string;
        building: { name: string };
      }[]
    >([]),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [limit, setLimit] = useState(6);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/publications/apartments/project/${projectId}`, {
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("Не удалось загрузить квартиры");
        setItems(await r.json());
        setLoaded(true);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [projectId]);
  const available = items
    .filter((a) => a.status !== "SOLD")
    .sort(
      (a, b) =>
        Number(a.rooms === 0) - Number(b.rooms === 0) || a.floor - b.floor,
    );
  return (
    <div className="space-y-5">
      <h1>Написать администратору</h1>
      <p className="text-muted-foreground">
        Выберите квартиру, по которой хотите задать вопрос. Её данные будут
        доступны администратору в переписке.
      </p>
      {error && <p role="alert">{error}</p>}
      {!loaded && !error && <p role="status">Загружаем квартиры…</p>}
      {loaded && !available.length && (
        <p>В этом ЖК пока нет доступных квартир для обращения.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {available.slice(0, limit).map((a) => (
          <Link
            key={a.id}
            href={`/messages?apartment=${a.id}`}
            className="space-y-2 rounded-xl border bg-card p-5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <p className="font-semibold">
              {a.rooms === 0 ? "Студия" : `${a.rooms}-комнатная`} · {a.area} м²
            </p>
            <p className="text-sm text-muted-foreground">
              {a.building.name} · {a.floor} этаж · № {a.number}
            </p>
          </Link>
        ))}
      </div>
      {available.length > limit && (
        <Button variant="outline" onClick={() => setLimit((n) => n + 6)}>
          Показать ещё
        </Button>
      )}
    </div>
  );
}
export function Messages({
  id,
  apartmentId,
  projectId,
}: {
  id?: string;
  apartmentId?: string;
  projectId?: string;
}) {
  const { state, reload } = useAuth();
  const destination = id
    ? `/messages/${id}`
    : apartmentId
      ? `/messages?apartment=${apartmentId}`
      : projectId
        ? `/messages?project=${projectId}`
        : "/messages";
  if (state.status === "loading")
    return <p role="status">Проверяем аккаунт…</p>;
  if (state.status === "unavailable")
    return (
      <div className="space-y-4">
        <p role="alert">Не удалось проверить аккаунт.</p>
        <Button onClick={() => void reload()}>Повторить</Button>
      </div>
    );
  if (!state.user)
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <h1>Войдите для переписки</h1>
        <p>Чтобы написать администратору и получать ответы, нужен аккаунт.</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href={`/login?next=${encodeURIComponent(destination)}`}>
              Войти
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/register?next=${encodeURIComponent(destination)}`}>
              Зарегистрироваться
            </Link>
          </Button>
        </div>
      </div>
    );
  return (
    <div key={`${state.user.id}:${state.user.role}:${state.user.developerId}`}>
      {id ? (
        <Chat key={id} id={id} />
      ) : apartmentId ? (
        <NewConversation key={apartmentId} apartmentId={apartmentId} />
      ) : projectId ? (
        <ChooseApartment key={projectId} projectId={projectId} />
      ) : (
        <Inbox />
      )}
    </div>
  );
}
