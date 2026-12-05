"use client";

import { Select } from "@/components/ui/input";

/**
 * The compliance picker reloads the client list as soon as it changes, so the
 * compliance shown here is always the one "Apply" maps (it used to keep the
 * previously loaded one until "Show clients" was clicked).
 */
export function TypeSelect({
  defaultValue,
  options,
}: {
  defaultValue: string;
  options: { id: string; label: string }[];
}) {
  return (
    <Select
      id="type"
      name="type"
      defaultValue={defaultValue}
      required
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
    >
      <option value="">— choose —</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}
