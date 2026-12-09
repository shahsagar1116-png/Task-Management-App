export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-violet-400/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-sm font-bold ring-1 ring-white/25">
            SBS
          </span>
          <span className="text-sm font-medium text-white/90">Sagar B Shah &amp; Associates</span>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl font-semibold leading-tight">Every client compliance, on time.</h1>
          <p className="mt-3 text-white/75">
            GST, TDS, Income Tax, ROC and payroll tasks in one place, with document follow-ups and daily reminders.
          </p>
        </div>
        <p className="relative text-xs text-white/60">Internal use only</p>
      </section>
      <section className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-sm">
          <p className="mb-6 text-center text-sm font-medium text-muted-foreground lg:hidden">
            Sagar B Shah &amp; Associates
          </p>
          {children}
        </div>
      </section>
    </main>
  );
}
