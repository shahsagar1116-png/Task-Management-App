import Link from "next/link";
import { cn } from "@/lib/utils";
import { nextSort, type ClientSort } from "@/lib/clients";

/**
 * A table heading that sorts by client code or name; a second click reverses
 * it. Give `href` where the server sorts, `onSort` where the page does.
 */
export function SortHeader({
  column,
  label,
  sort,
  href,
  onSort,
  className,
}: {
  column: "name" | "code";
  label: string;
  sort: ClientSort;
  href?: (s: ClientSort) => string;
  onSort?: (s: ClientSort) => void;
  className?: string;
}) {
  const active = sort === column || sort === `-${column}`;
  const next = nextSort(sort, column);
  const look = cn("inline-flex items-center gap-1 hover:text-slate-900", active && "text-slate-900");
  const inner = (
    <>
      {label}
      <span aria-hidden className={active ? "" : "opacity-50"}>
        {active ? (sort === column ? "↑" : "↓") : "↕"}
      </span>
    </>
  );
  const title = `Sort by ${column}`;
  return (
    <th className={className} aria-sort={active ? (sort === column ? "ascending" : "descending") : "none"}>
      {href ? (
        <Link href={href(next)} className={look} title={title}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={() => onSort?.(next)} className={cn(look, "cursor-pointer [font:inherit] [letter-spacing:inherit] [text-transform:inherit]")} title={title}>
          {inner}
        </button>
      )}
    </th>
  );
}
