import { cn } from "@/lib/utils";

// Soft colour pairs; the same name always gets the same colour.
const TONES = [
  "bg-indigo-100 text-indigo-700",
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-700",
  "bg-violet-100 text-violet-700",
  "bg-teal-100 text-teal-700",
  "bg-orange-100 text-orange-700",
];

export function initialsOf(name: string, max = 2) {
  const words = name.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w));
  return words.map((w) => w[0]!.toUpperCase()).slice(0, max).join("") || "?";
}

function toneOf(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

/** Round badge with a person's or client's initials. */
export function Avatar({
  name,
  size = "md",
  square = false,
  className,
}: {
  name: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  square?: boolean;
  className?: string;
}) {
  const sizes = {
    xs: "h-5 w-5 text-[0.55rem]",
    sm: "h-6 w-6 text-[0.6rem]",
    md: "h-8 w-8 text-xs",
    lg: "h-10 w-10 text-sm",
    xl: "h-14 w-14 text-lg",
  };
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center font-semibold ring-2 ring-white",
        square ? "rounded-xl" : "rounded-full",
        sizes[size],
        toneOf(name),
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

/** Avatar plus name, for "Assigned to" cells. */
export function Person({ name, muted }: { name: string; muted?: boolean }) {
  if (!name) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-2">
      {!muted && <Avatar name={name} size="sm" />}
      <span className={muted ? "text-muted-foreground" : undefined}>{name}</span>
    </span>
  );
}
