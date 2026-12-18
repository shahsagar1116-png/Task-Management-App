import Link from "next/link";
import { cn } from "@/lib/utils";

const chip = "inline-flex max-w-full items-center gap-1 truncate rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-100";

/** A client tag. With href, clicking it opens the filtered list. */
export function Tag({ tag, href, className }: { tag: string; href?: string; className?: string }) {
  if (href)
    return (
      <Link href={href} className={cn(chip, "hover:bg-indigo-100", className)} title={`Show clients tagged ${tag}`}>
        {tag}
      </Link>
    );
  return <span className={cn(chip, className)}>{tag}</span>;
}

/** A row of tags; nothing when there are none. */
export function Tags({ tags, hrefFor, className }: { tags: string[]; hrefFor?: (tag: string) => string; className?: string }) {
  if (!tags?.length) return null;
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {tags.map((t) => (
        <Tag key={t} tag={t} href={hrefFor?.(t)} />
      ))}
    </span>
  );
}

/** Address of the client list showing one tag. */
export function clientTagHref(tag: string) {
  return `/clients?tag=${encodeURIComponent(tag)}`;
}
