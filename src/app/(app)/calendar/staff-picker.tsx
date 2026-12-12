"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui/input";
import { Spinner } from "@/components/ui/submit-button";

/** "Whose tasks" picker for partners and managers: opens the calendar for that person. */
export function StaffPicker({
  value,
  day,
  me,
  users,
}: {
  value: string;
  day: string;
  me: string;
  users: { id: string; name: string; active: boolean }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="whitespace-nowrap text-muted-foreground">Showing</span>
      <Select
        aria-label="Whose tasks"
        value={value}
        className="w-auto min-w-[11rem]"
        onChange={(e) => {
          const p = new URLSearchParams({ d: day });
          if (e.target.value) p.set("staff", e.target.value);
          start(() => router.push(`/calendar?${p}`));
        }}
      >
        <option value="">Everyone</option>
        <option value={me}>My tasks</option>
        <option value="none">Not assigned</option>
        {users
          .filter((u) => u.id !== me)
          .map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
              {u.active ? "" : " (inactive)"}
            </option>
          ))}
      </Select>
      {pending && <Spinner className="h-3.5 w-3.5" />}
    </label>
  );
}
