import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Opening a notice marks it read and goes to its task. RLS: own notices only.
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const back = new URL("/notifications", request.url);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.redirect(back);
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .select("task_id")
    .maybeSingle<{ task_id: string | null }>();
  revalidatePath("/", "layout");
  return NextResponse.redirect(data?.task_id ? new URL(`/tasks/${data.task_id}`, request.url) : back);
}
