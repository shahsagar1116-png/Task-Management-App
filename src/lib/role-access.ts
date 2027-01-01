// What each role can do, shown as a comparison table on the Users page (where a
// partner ticks what Manager and Staff may do) and on the dashboard.
// Rows with a `perm` follow the ticks; the database enforces them
// (0013_role_permissions.sql). Rows without one are fixed rules.

import type { Role } from "./roles";
import type { Permission } from "./permissions";

/** true = allowed, false = not allowed, text = allowed with a limit. */
export type Access = true | false | string;

export type AccessRow = {
  action: string;
  /** Short help under the action. */
  hint?: string;
} & (
  | { perm: Permission; /** Shown instead of a cross when not ticked. */ offText?: string; needs?: Permission }
  | { perm?: undefined; fixed: Record<Role, Access> }
);
export type AccessGroup = { title: string; rows: AccessRow[] };

const PARTNER_ONLY: Record<Role, Access> = { partner: true, manager: false, staff: false };
const EVERYONE: Record<Role, Access> = { partner: true, manager: true, staff: true };

export const ROLE_ACCESS: AccessGroup[] = [
  {
    title: "Clients",
    rows: [
      { action: "See the client list and client pages", fixed: EVERYONE },
      { action: "Add, edit and import clients", perm: "clients_edit" },
      { action: "Export the client list to Excel", perm: "clients_export" },
      { action: "Archive and unarchive clients", perm: "clients_archive" },
    ],
  },
  {
    title: "Compliances and due dates",
    rows: [
      { action: "Map compliances to clients", hint: "One by one or in bulk", perm: "compliance_mapping" },
      {
        action: "Compliance types, checklists, due-date calendar and holidays",
        hint: "Includes entering extensions",
        perm: "compliance_setup",
      },
      { action: "Run \"Generate tasks\"", perm: "generate_tasks" },
      { action: "Edit WhatsApp / email message templates", perm: "templates_edit" },
    ],
  },
  {
    title: "Tasks",
    rows: [
      {
        action: "See and work on all tasks",
        hint: "Also the full-firm dashboard and all follow-ups",
        perm: "tasks_all",
        offText: "Own tasks only",
      },
      {
        action: "Give work to others",
        hint: "Create tasks for others, reassign, change any due date. Needs \"See and work on all tasks\"",
        perm: "tasks_assign",
        offText: "Own tasks only",
        needs: "tasks_all",
      },
      {
        action: "Mark \"Filed / Completed\" or \"Not applicable\"",
        hint: "Also file own work straight from In progress, reopen a closed task, and change the ARN or filing date",
        perm: "tasks_close",
      },
      {
        action: "Open and review a task when chosen as its reviewer",
        hint: "Also without \"See and work on all tasks\". Other people's tasks stay hidden",
        fixed: { partner: true, manager: true, staff: false },
      },
      { action: "Archive and unarchive tasks", hint: "Also remove a document or a work step from a task", perm: "tasks_archive" },
      { action: "Create own tasks, move status up to \"Ready for review\"", fixed: EVERYONE },
      { action: "Comments, steps, checklist ticks and follow-ups on own tasks", fixed: EVERYONE },
    ],
  },
  {
    title: "Users, firm settings and emails",
    rows: [
      { action: "Add users, change roles, deactivate users", hint: "Always partner only", fixed: PARTNER_ONLY },
      {
        action: "Firm settings",
        hint: "Client code format, morning emails, auto reminders. Always partner only",
        fixed: PARTNER_ONLY,
      },
      { action: "8 AM email: firm summary", fixed: PARTNER_ONLY },
      { action: "8 AM email: own overdue and due tasks", fixed: EVERYONE },
      { action: "In-app notices", hint: "Assigned to you, sent back, ready for your review", fixed: EVERYONE },
    ],
  },
];

/** What one role gets on one row, given that role's ticks. */
export function accessFor(row: AccessRow, role: Role, ticks: Set<Permission>): Access {
  if (row.perm === undefined) return row.fixed[role];
  if (ticks.has(row.perm)) return true;
  return row.offText ?? false;
}
