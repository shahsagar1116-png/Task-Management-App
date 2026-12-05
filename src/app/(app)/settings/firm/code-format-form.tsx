"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { sampleCode, type CodeFormat } from "@/lib/clients";
import { saveCodeFormat, type CodeFormatState } from "./actions";

export function CodeFormatForm({ initial }: { initial: CodeFormat }) {
  const [state, action, pending] = useActionState<CodeFormatState, FormData>(saveCodeFormat, {});
  const [prefix, setPrefix] = useState(initial.prefix);
  const [digits, setDigits] = useState(initial.digits);
  const p = prefix.replace(/\s+/g, "").toUpperCase();

  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.message && <Alert tone="success">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="prefix">Prefix</Label>
          <Input
            id="prefix"
            name="prefix"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            maxLength={10}
            placeholder="SBS"
            className="uppercase"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="digits">Digits in the number</Label>
          <Select id="digits" name="digits" value={digits} onChange={(e) => setDigits(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label>New codes will look like</Label>
          <p className="flex h-9 items-center font-mono text-sm">
            {sampleCode({ prefix: p, digits })}, {`${p}${"2".padStart(digits, "0")}`} …
          </p>
        </div>
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
