import Link from "next/link";
import type { ReactNode } from "react";
export function EntityCard({
  id,
  href,
  title,
  description,
  status,
  children,
}: {
  id?: string;
  href: string;
  title: string;
  description?: string;
  status?: string;
  children?: ReactNode;
}) {
  return (
    <Link
      id={id}
      href={href}
      prefetch={false}
      scroll={false}
      className="group block min-w-0 rounded-xl border bg-card p-5 text-card-foreground transition-colors hover:border-primary hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="min-w-0 flex-1 break-words text-lg font-semibold group-hover:text-primary">
          {title}
        </h3>
        {status && (
          <span className="shrink-0 rounded-md bg-secondary px-2 py-1 text-xs font-medium">
            {status === "PUBLISHED" ? "Опубликовано" : "Черновик"}
          </span>
        )}
      </div>
      {description && (
        <p className="mt-3 break-words text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      )}
      {children}
      <p className="mt-5 text-sm font-medium text-link">Открыть управление</p>
    </Link>
  );
}
