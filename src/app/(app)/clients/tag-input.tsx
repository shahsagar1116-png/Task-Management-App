"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { TAG_MAX_COUNT, TAG_MAX_LENGTH, cleanTag, matchTagSpelling } from "@/lib/clients";

/**
 * Pick several tags: type one and press Enter (or a comma), or click one the
 * firm already uses. Sent as one hidden field, one tag per line.
 */
export function TagInput({ name, initial, suggestions }: { name: string; initial: string[]; suggestions: string[] }) {
  const [tags, setTags] = useState<string[]>(initial);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");

  const add = (text: string) => {
    const t = cleanTag(text);
    setDraft("");
    if (!t) return;
    if (t.length > TAG_MAX_LENGTH) return setNote(`A tag can be at most ${TAG_MAX_LENGTH} characters.`);
    const [spelled] = matchTagSpelling([t], suggestions);
    setTags((cur) => {
      if (cur.some((x) => x.toLowerCase() === spelled.toLowerCase())) return cur;
      if (cur.length >= TAG_MAX_COUNT) {
        setNote(`A client can have at most ${TAG_MAX_COUNT} tags.`);
        return cur;
      }
      setNote("");
      return [...cur, spelled];
    });
  };
  const remove = (t: string) => {
    setNote("");
    setTags((cur) => cur.filter((x) => x !== t));
  };

  const picked = new Set(tags.map((t) => t.toLowerCase()));
  const d = draft.trim().toLowerCase();
  const offer = suggestions.filter((s) => !picked.has(s.toLowerCase()) && (!d || s.toLowerCase().includes(d))).slice(0, 24);

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name={name} value={[...tags, cleanTag(draft)].filter(Boolean).join("\n")} />
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background px-2 py-1.5 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2 pr-1 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-100">
            {t}
            <button
              type="button"
              onClick={() => remove(t)}
              className="rounded-full px-1 text-indigo-400 hover:bg-indigo-100 hover:text-indigo-700"
              aria-label={`Remove tag ${t}`}
            >
              ×
            </button>
          </span>
        ))}
        <Input
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;]/.test(v)) v.split(/[,;]/).forEach((part, i, all) => (i < all.length - 1 ? add(part) : setDraft(part)));
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && tags.length) {
              remove(tags[tags.length - 1]);
            }
          }}
          onBlur={() => add(draft)}
          maxLength={TAG_MAX_LENGTH + 5}
          placeholder={tags.length ? "Add another tag" : "Type a tag, e.g. ITR only, and press Enter"}
          aria-label="Add a tag"
          className="h-7 min-w-[12rem] flex-1 border-0 px-1 shadow-none focus-visible:ring-0"
        />
      </div>
      {note && <p className="text-xs text-destructive">{note}</p>}
      {offer.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Tags already in use:</span>
          {offer.map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(s)}
              className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
