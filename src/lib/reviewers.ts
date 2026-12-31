import type { Role } from "./roles";

/** Only a partner or manager whose login is on can review. The database checks the same. */
export function canReview(u: { role: Role; active: boolean }) {
  return u.active && u.role !== "staff";
}

export type ReviewerMap = { type: string; staff: string | null; reviewer: string | null };
export type ReviewerClient = { staff: string | null; reviewer: string | null; maps: ReviewerMap[] };

/**
 * Who does and who reviews a client's work now, for the chosen compliances:
 * one line per pair of people, with the compliances it covers. A compliance
 * without its own reviewer goes to the client's reviewer.
 */
export function currentReviewers(c: ReviewerClient, types: Set<string>) {
  const lines: { staff: string | null; reviewer: string | null; types: string[] }[] = [];
  for (const m of c.maps) {
    if (!types.has(m.type)) continue;
    const reviewer = m.reviewer ?? c.reviewer;
    const line = lines.find((l) => l.staff === m.staff && l.reviewer === reviewer);
    if (line) line.types.push(m.type);
    else lines.push({ staff: m.staff, reviewer, types: [m.type] });
  }
  return lines;
}
