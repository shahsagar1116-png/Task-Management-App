import { cn } from "@/lib/utils";

/** "Sagar B Shah & Associates" -> "SBS". */
export function brandInitials(text: string, max = 3) {
  return (
    text
      .split(/\s+/)
      .filter((w) => /^[A-Za-z]/.test(w))
      .map((w) => w[0]!.toUpperCase())
      .slice(0, max)
      .join("") || "TM"
  );
}

/** Small square badge: white initials over a green line, like the app icon. */
export function BrandBadge({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-10 w-10 shrink-0 flex-col items-center justify-center gap-[3px] rounded-xl bg-brand font-heading text-xs font-bold leading-none tracking-wide text-white",
        className,
      )}
    >
      {brandInitials(name)}
      <span className="h-[2px] w-[45%] rounded-full bg-brand-green" />
    </span>
  );
}

/**
 * The firm's name as on its brand sheet: bold name, thin white line with dots
 * at the ends, green spaced-out "Chartered Accountants". For brand-blue backgrounds.
 */
export function BrandLockup({ name, size = "sm" }: { name: string; size?: "sm" | "lg" }) {
  const lg = size === "lg";
  const [first, second] = name.split(/\s+(?=&)/);
  return (
    <span className={cn("inline-flex flex-col font-heading text-white", lg ? "items-center" : "w-full")}>
      <span className={cn("block font-bold", lg ? "text-center text-4xl leading-[1.3]" : "text-[0.95rem] leading-snug")}>
        {first}
        {second && <span className="block">{second}</span>}
      </span>
      <span aria-hidden className={cn("flex w-full items-center", lg ? "my-4" : "my-2")}>
        <Dot lg={lg} />
        <span className="h-px flex-1 bg-white/70" />
        <Dot lg={lg} />
      </span>
      <span
        className={cn(
          "block whitespace-nowrap uppercase text-brand-green",
          lg ? "text-sm font-medium tracking-[0.3em]" : "text-[0.56rem] font-semibold tracking-[0.17em]",
        )}
      >
        Chartered Accountants
      </span>
    </span>
  );
}

function Dot({ lg }: { lg: boolean }) {
  return <span className={cn("shrink-0 bg-white", lg ? "h-1 w-1" : "h-[3px] w-[3px]")} />;
}
