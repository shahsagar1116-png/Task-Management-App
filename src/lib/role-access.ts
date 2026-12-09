// What each role can do, shown as a comparison table on the Users page.
// This is a plain-words copy of the real rules: the database (Row Level
// Security and triggers in supabase/migrations) and the page checks enforce
// them. When a permission changes there, change this list too.

import type { Role } from "./roles";

/** true = allowed, false = not allowed, text = allowed with a limit. */
export type Access = true | false | string;

export type AccessRow = { action: string } & Record<Role, Access>;
export type AccessGroup = { title: string; rows: AccessRow[] };

export const ROLE_ACCESS: AccessGroup[] = [
  {
    title: "Users and firm settings",
    rows: [
      { action: "Add users, change roles, deactivate users", partner: true, manager: false, staff: false },
      { action: "Firm settings (client code format, morning emails, auto reminders)", partner: true, manager: false, staff: false },
      { action: "Edit WhatsApp / email message templates", partner: true, manager: true, staff: false },
    ],
  },
  {
    title: "Clients",
    rows: [
      { action: "See the client list and client pages", partner: true, manager: true, staff: true },
      { action: "Add and edit clients", partner: true, manager: true, staff: false },
      { action: "Import clients from Excel", partner: true, manager: true, staff: false },
      { action: "Export the client list to Excel", partner: true, manager: true, staff: false },
      { action: "Delete (archive) and restore clients", partner: true, manager: false, staff: false },
    ],
  },
  {
    title: "Compliances and due dates",
    rows: [
      { action: "Map compliances to clients (one by one or in bulk)", partner: true, manager: true, staff: false },
      { action: "Add and edit compliance types and checklists", partner: true, manager: true, staff: false },
      { action: "Edit the due-date calendar and enter extensions", partner: true, manager: true, staff: false },
      { action: "Run \"Generate tasks\"", partner: true, manager: true, staff: false },
    ],
  },
  {
    title: "Tasks",
    rows: [
      { action: "See tasks", partner: "All tasks", manager: "All tasks", staff: "Own tasks only" },
      { action: "Create tasks", partner: "For anyone", manager: "For anyone", staff: "For self only" },
      { action: "Reassign tasks", partner: true, manager: true, staff: false },
      { action: "Change due date", partner: true, manager: true, staff: "Own manual tasks only" },
      { action: "Move status up to \"Ready for review\"", partner: true, manager: true, staff: "Own tasks only" },
      { action: "Mark \"Filed / Completed\" (with ARN)", partner: true, manager: true, staff: false },
      { action: "Mark \"Not applicable\" or reopen a closed task", partner: true, manager: true, staff: false },
      { action: "Change ARN or filing date after filing", partner: true, manager: true, staff: false },
      { action: "Comments, tick and add checklist documents", partner: true, manager: true, staff: "Own tasks only" },
      { action: "Remove a document from a checklist", partner: true, manager: false, staff: false },
      { action: "Export tasks to Excel", partner: "All tasks", manager: "All tasks", staff: "Own tasks only" },
      { action: "Delete (archive) and restore tasks", partner: true, manager: false, staff: false },
    ],
  },
  {
    title: "Follow-ups",
    rows: [
      { action: "Send WhatsApp / email and log calls", partner: true, manager: true, staff: "Own tasks only" },
      { action: "See follow-up history", partner: "All clients", manager: "All clients", staff: "Own tasks only" },
    ],
  },
  {
    title: "Dashboard and emails",
    rows: [
      { action: "Dashboard", partner: "Full firm", manager: "Full firm", staff: "Own workload" },
      { action: "8 AM email: own overdue and due tasks", partner: true, manager: true, staff: true },
      { action: "8 AM email: firm summary", partner: true, manager: false, staff: false },
      { action: "In-app notices (assigned to you, sent back, ready for your review)", partner: true, manager: true, staff: true },
    ],
  },
];
