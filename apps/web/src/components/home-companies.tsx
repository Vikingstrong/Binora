import Link from "next/link";
import Image from "next/image";
import { connection } from "next/server";
import { get, type Company } from "./publications";
import { PublicRetry } from "./public-retry";
export async function HomeCompanies() {
  await connection();
  let companies: Company[];
  try {
    companies = await get<Company[]>("homepage/companies");
  } catch {
    return (
      <div role="alert" className="space-y-3">
        <p>Не удалось загрузить застройщиков.</p>
        <PublicRetry />
      </div>
    );
  }
  if (!companies.length)
    return (
      <p className="text-muted-foreground">
        Застройщики появятся после публикации жилых комплексов.
      </p>
    );
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {companies.map((c) => (
        <Link
          key={c.id}
          href={`/developers/${c.id}`}
          className="overflow-hidden rounded-xl border bg-card transition-colors hover:border-ring focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {c.photos[0] ? (
            <Image
              unoptimized
              src={c.photos[0].url}
              alt={c.photos[0].altText}
              width={c.photos[0].width}
              height={c.photos[0].height}
              className="aspect-[16/10] w-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex aspect-[16/10] items-center justify-center bg-muted p-8"
            >
              {c.logo ? (
                <Image
                  unoptimized
                  src={c.logo.url}
                  alt=""
                  width={c.logo.width}
                  height={c.logo.height}
                  className="max-h-32 w-auto max-w-full object-contain"
                />
              ) : (
                <span className="text-4xl font-semibold text-muted-foreground">
                  {c.name.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
          )}
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              {c.logo && (
                <Image
                  unoptimized
                  src={c.logo.url}
                  alt={c.logo.altText}
                  width={c.logo.width}
                  height={c.logo.height}
                  className="h-12 w-16 object-contain"
                />
              )}
              <h3 className="min-w-0 break-words text-lg">{c.name}</h3>
            </div>
            {c.description && (
              <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">
                {c.description}
              </p>
            )}
            <p className="text-sm font-semibold text-link">
              О компании и её ЖК →
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
