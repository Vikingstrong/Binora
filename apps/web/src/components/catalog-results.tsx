import Link from "next/link";
import { get, ProjectCards, type Project } from "./publications";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { PublicRetry } from "./public-retry";
type Params = Record<string, string | string[] | undefined>;
type Data = {
  items: Project[];
  total: number;
  page: number;
  pageSize: number;
  companies: { id: string; name: string }[];
  cities: string[];
  years: number[];
};
export async function CatalogResults({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      value.forEach((v) => query.append(key, v));
    } else if (value) query.set(key, value);
  }
  let data: Data;
  try {
    data = await get<Data>(`catalog${query.size ? "?" + query : ""}`);
  } catch {
    return (
      <div role="alert" className="space-y-4 rounded-xl border bg-card p-6">
        <p>
          Не удалось загрузить каталог. Проверьте условия поиска или повторите
          попытку.
        </p>
        <PublicRetry />
        <Link href="/catalog" className="ml-4 text-link underline">
          Сбросить фильтры
        </Link>
      </div>
    );
  }
  const value = (key: string) =>
    typeof params[key] === "string" ? (params[key] as string) : "";
  const selectClass =
    "h-11 w-full min-w-0 rounded-lg border border-input bg-field px-3 text-base";
  const pageLink = (page: number) => {
    const q = new URLSearchParams(query);
    q.set("page", String(page));
    return `/catalog?${q}`;
  };
  return (
    <div className="space-y-8">
      <form
        key={query.toString()}
        action="/catalog"
        method="get"
        className="grid grid-cols-2 items-end gap-4 rounded-xl border bg-card p-4 sm:p-6 lg:grid-cols-3"
      >
        <label className="col-span-2 grid gap-2 text-sm lg:col-span-3">
          Поиск по названию ЖК
          <Input
            name="q"
            defaultValue={value("q")}
            maxLength={160}
            placeholder="Например, Next Residence"
          />
        </label>
        <label className="grid min-w-0 gap-2 text-sm">
          Компания
          <select
            className={selectClass}
            name="developerId"
            defaultValue={value("developerId")}
          >
            <option value="">Все компании</option>
            {value("developerId") &&
              !data.companies.some((c) => c.id === value("developerId")) && (
                <option value={value("developerId")}>
                  Компания недоступна
                </option>
              )}
            {data.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-2 text-sm">
          Город
          <select
            className={selectClass}
            name="city"
            defaultValue={value("city")}
          >
            <option value="">Все города</option>
            {value("city") && !data.cities.includes(value("city")) && (
              <option>{value("city")}</option>
            )}
            {data.cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-2 text-sm">
          Состояние
          <select
            className={selectClass}
            name="constructionStatus"
            defaultValue={value("constructionStatus")}
          >
            <option value="">Любое состояние</option>
            <option value="UNDER_CONSTRUCTION">Строится</option>
            <option value="COMPLETED">Готов</option>
          </select>
        </label>
        <label className="grid min-w-0 gap-2 text-sm">
          Год завершения
          <select
            className={selectClass}
            name="completionYear"
            defaultValue={value("completionYear")}
          >
            <option value="">Любой год</option>
            {value("completionYear") &&
              !data.years.includes(Number(value("completionYear"))) && (
                <option>{value("completionYear")}</option>
              )}
            {data.years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <div className="col-span-2 flex flex-wrap gap-3 lg:col-span-2">
          <Button type="submit">Найти ЖК</Button>
          <Button asChild variant="outline">
            <Link href="/catalog">Сбросить</Link>
          </Button>
        </div>
      </form>
      <p role="status" className="text-sm text-muted-foreground">
        Найдено ЖК: {data.total}
      </p>
      {data.items.length ? (
        <ProjectCards projects={data.items} />
      ) : (
        <div className="space-y-3 rounded-xl border bg-card p-6">
          <h2 className="text-xl">Жилые комплексы не найдены</h2>
          <p className="text-muted-foreground">
            Попробуйте изменить условия поиска.
          </p>
          <Link href="/catalog" className="text-link underline">
            Показать все ЖК
          </Link>
        </div>
      )}
      {data.total > data.pageSize && (
        <nav
          aria-label="Страницы каталога"
          className="flex flex-wrap items-center gap-3"
        >
          {data.page > 1 && (
            <Button asChild variant="outline">
              <Link href={pageLink(data.page - 1)}>Назад</Link>
            </Button>
          )}
          <span className="text-sm text-muted-foreground">
            Страница {data.page} из {Math.ceil(data.total / data.pageSize)}
          </span>
          {data.page * data.pageSize < data.total && (
            <Button asChild variant="outline">
              <Link href={pageLink(data.page + 1)}>Далее</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
