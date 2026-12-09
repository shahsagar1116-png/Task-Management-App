// Permissions a partner can turn on or off for the Manager and Staff roles
// (Users page). The database has the same list and the same starting values
// (0013_role_permissions.sql: permission_keys, default_permission) and is what
// really enforces them; the screens use this copy to show or hide buttons.

import type { Role } from "./roles";

export const PERMISSIONS = [
  "clients_edit",
  "clients_export",
  "clients_archive",
  "compliance_mapping",
  "compliance_setup",
  "generate_tasks",
  "templates_edit",
  "tasks_all",
  "tasks_assign",
  "tasks_close",
  "tasks_archive",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const EDITABLE_ROLES = ["manager", "staff"] as const;
export type EditableRole = (typeof EDITABLE_ROLES)[number];

export function isPermission(v: unknown): v is Permission {
  return typeof v === "string" && (PERMISSIONS as readonly string[]).includes(v);
}
export function isEditableRole(v: unknown): v is EditableRole {
  return v === "manager" || v === "staff";
}

/** What each role could do before permissions became editable. */
export function defaultPermission(role: Role, perm: Permission): boolean {
  if (role === "partner") return true;
  if (role === "manager") return perm !== "clients_archive" && perm !== "tasks_archive";
  return false;
}

/** Ticks for one role: saved ticks over the starting values. Partner: always all. */
export function roleTicks(role: Role, saved: { role: string; permission: string; allowed: boolean }[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const p of PERMISSIONS) {
    const row = saved.find((s) => s.role === role && s.permission === p);
    if (role === "partner" || (row ? row.allowed : defaultPermission(role, p))) out.add(p);
  }
  // Same rule as has_perm(): giving work to others needs "see all tasks".
  if (role !== "partner" && !out.has("tasks_all")) out.delete("tasks_assign");
  return out;
}
