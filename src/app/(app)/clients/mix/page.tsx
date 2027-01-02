import Link from "next/link";
import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { CATEGORIES, parsePeriodLabel, todayIst } from "@/lib/compliance";
import { listComplianceTypes } from "@/lib/compliance-db";
import { buildClientMix, type MixClient } from "@/lib/client-mix";
import { buttonVariants } from "@/components/ui/button";
import { NotAllowed } from "../../not-allowed";
import { MixView } from "./mix-view";

export const metadata = { title: "Client mix" };

// Partner only (Sagar, 02-01-2027), whatever the role ticks on the Users page say.
export default async function ClientMixPage() {
  const supabase = await createClient();
  const [session, clients, types, maps] = await Promise.all([
    requireSession(),
    fetchAll<MixClient>(() =>
      supabase
        .from("clients")
        .select("id, name, code:client_code, type")
        .eq("is_deleted", false)
        .eq("active", true)
        .order("id")
        .returns<MixClient[]>(),
    ),
    listComplianceTypes(supabase),
    fetchAll<{ client_id: string; compliance_type_id: string; end_period: string | null }>(() =>
      supabase
        .from("client_compliances")
        .select("client_id, compliance_type_id, end_period")
        .eq("is_deleted", false)
        .eq("active", true)
        .order("id"),
    ),
  ]);
  if (session.user.role !== "partner") return <NotAllowed who="a partner" />;

  const error = clients.error?.message ?? types.error ?? maps.error?.message;
  const today = todayIst();
  const mix = buildClientMix({
    clients: clients.data,
    compliances: types.types,
    // Work that has stopped (its last period is over) is not part of the mix.
    mappings: maps.data.filter((m) => {
      const end = m.end_period ? parsePeriodLabel(m.end_period) : null;
      return !end || end.end >= today;
    }),
    categoryOrder: CATEGORIES,
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Client mix</h1>
          <p className="text-sm text-muted-foreground">
            Active clients by type and by the compliances you do for them. Click any number to see the clients.
          </p>
        </div>
        <Link href="/clients" className={buttonVariants({ variant: "outline", className: "ml-auto" })}>
          Back to clients
        </Link>
      </div>
      {error ? <p className="text-sm text-destructive">Could not load the client mix: {error}</p> : <MixView mix={mix} />}
    </div>
  );
}
