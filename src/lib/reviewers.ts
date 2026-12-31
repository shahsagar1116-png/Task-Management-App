import type { Role } from "./roles";

/** Only a partner or manager whose login is on can review. The database checks the same. */
export function canReview(u: { role: Role; active: boolean }) {
  return u.active && u.role !== "staff";
}
