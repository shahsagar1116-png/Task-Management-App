import { BrandLockup } from "@/components/ui/brand";

const FIRM = "Sagar B Shah & Associates";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col lg:grid lg:grid-cols-2">
      <section className="flex flex-col items-center justify-center bg-brand px-6 py-10 text-white lg:justify-between lg:p-12">
        <span className="hidden lg:block" />
        <div className="flex flex-col items-center text-center">
          <span className="hidden lg:block">
            <BrandLockup name={FIRM} size="lg" />
          </span>
          <span className="lg:hidden">
            <BrandLockup name={FIRM} />
          </span>
          <p className="mt-12 hidden max-w-sm text-sm leading-relaxed text-white/80 lg:block">
            Every client compliance, on time. GST, TDS, Income Tax, ROC and payroll tasks in one place.
          </p>
        </div>
        <p className="hidden text-xs text-white/65 lg:block">Internal use only</p>
      </section>
      <section className="flex flex-1 items-start justify-center p-4 pt-8 sm:p-8 lg:items-center">
        <div className="w-full max-w-sm">{children}</div>
      </section>
    </main>
  );
}
