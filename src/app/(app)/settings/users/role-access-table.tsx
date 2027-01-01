import { TableScroll } from "@/components/ui/table-scroll";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/roles";
import { ROLE_ACCESS, accessFor, type Access } from "@/lib/role-access";
import type { Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { PermissionToggle } from "./permission-toggle";

export function AccessMark({ value }: { value: Access }) {
  if (value === true)
    return (
      <span className="inline-flex size-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200" title="Allowed">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
        <span className="sr-only">Yes</span>
      </span>
    );
  if (value === false)
    return (
      <span className="inline-flex size-6 items-center justify-center rounded-full bg-rose-50 text-rose-500 ring-1 ring-rose-200" title="Not allowed">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
        <span className="sr-only">No</span>
      </span>
    );
  return (
    <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
      {value}
    </span>
  );
}

/**
 * What a partner, manager and staff member can do. With `editable`, the
 * Manager and Staff cells of rows that follow a permission are switches.
 */
export function RoleAccessTable({
  ticks,
  editable = false,
}: {
  ticks: Record<Role, Set<Permission>>;
  editable?: boolean;
}) {
  return (
    <TableScroll>
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="py-2.5 pr-4 font-medium text-muted-foreground">What they can do</th>
            {ROLES.map((r) => (
              <th key={r} className="w-[17%] px-2 py-2.5 text-center font-semibold text-slate-900">
                {ROLE_LABELS[r]}
              </th>
            ))}
          </tr>
        </thead>
        {ROLE_ACCESS.map((group) => (
          <tbody key={group.title}>
            <tr>
              <th
                colSpan={ROLES.length + 1}
                className="bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                {group.title}
              </th>
            </tr>
            {group.rows.map((row, i) => (
              <tr key={row.action} className={cn(i > 0 && "border-t border-slate-100")}>
                <td className="py-2.5 pr-4 pl-3">
                  <div className="text-slate-700">{row.action}</div>
                  {row.hint && <div className="mt-0.5 text-xs text-muted-foreground">{row.hint}</div>}
                </td>
                {ROLES.map((r) => {
                  const value = accessFor(row, r, ticks[r]);
                  if (!editable || r === "partner" || row.perm === undefined)
                    return (
                      <td key={r} className="px-2 py-2.5 text-center">
                        <AccessMark value={value} />
                      </td>
                    );
                  const blockedBy = row.needs && !ticks[r].has(row.needs) ? row.needs : null;
                  return (
                    <td key={r} className="px-2 py-2.5 text-center">
                      <PermissionToggle
                        role={r}
                        perm={row.perm}
                        on={ticks[r].has(row.perm)}
                        offText={row.offText}
                        disabledReason={blockedBy ? "Turn on “See and work on all tasks” first" : undefined}
                        label={`${ROLE_LABELS[r]}: ${row.action}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </TableScroll>
  );
}

