// Work steps inside a task (0028_task_steps.sql): "Bills booking", "Bank reco".
// What the team does, not to be mixed up with the document checklist, which is
// what the client must send.

export const MAX_STEPS = 30;
export const STEP_MAX_LENGTH = 100;

export type StepState = "pending" | "done" | "not_needed";
export const isStepState = (v: unknown): v is StepState => v === "pending" || v === "done" || v === "not_needed";

/** A step in an editable list; `id` when it is already saved. */
export type StepInput = { id?: string; name: string };

const UUID = /^[0-9a-f-]{36}$/i;

/** Reads the list an editor sends (JSON). Blank rows are dropped; the same step twice is an error. */
export function parseSteps(json: string | undefined, max = MAX_STEPS): { steps: StepInput[]; errors: string[] } {
  let raw: unknown = [];
  try {
    raw = JSON.parse(json || "[]");
  } catch {
    return { steps: [], errors: ["The steps could not be read. Please try again."] };
  }
  const steps: StepInput[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(raw) ? (raw as Partial<StepInput>[]) : []) {
    const name = String(r?.name ?? "").trim().replace(/\s+/g, " ");
    if (!name) continue;
    if (name.length > STEP_MAX_LENGTH) errors.push(`Step “${name.slice(0, 30)}…” is too long (at most ${STEP_MAX_LENGTH} letters).`);
    if (seen.has(name.toLowerCase())) errors.push(`Step “${name}” is in the list twice.`);
    seen.add(name.toLowerCase());
    steps.push(typeof r?.id === "string" && UUID.test(r.id) ? { id: r.id, name } : { name });
  }
  if (steps.length > max) errors.push(`At most ${max} steps.`);
  return { steps, errors };
}

/** "2 of 4 done"; null for a task without steps. Steps marked "Not needed" are in neither number. */
export function stepsText(total: number, done: number): string | null {
  return total > 0 ? `${done} of ${total} done` : null;
}
