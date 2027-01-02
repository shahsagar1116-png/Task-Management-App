// Adjustable table columns, shared by the task list and the client list: which
// columns there are, and how each person has set them up (shown, order, width).
// Pure functions, no imports, so the unit tests can run them directly.

/** A column: heading, starting width in pixels, and whether it is shown to begin with. */
export type ColumnDef<K extends string = string> = { readonly key: K; readonly label: string; readonly width: number; readonly shown: boolean };
export type ColumnSetting<K extends string = string> = { key: K; width: number; shown: boolean };

/** A table's columns, and the cookie that remembers the set-up on this computer. The first column is always first and always shown. */
export type ColumnSet<K extends string = string> = { cookie: string; columns: readonly ColumnDef<K>[] };

export const MIN_COLUMN_WIDTH = 70;
export const MAX_COLUMN_WIDTH = 700;
export const clampWidth = (w: number) => Math.round(Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, w)));

export const labelOf = <K extends string>(set: ColumnSet<K>, key: K) => set.columns.find((c) => c.key === key)!.label;

export const usualColumns = <K extends string>(set: ColumnSet<K>): ColumnSetting<K>[] =>
  set.columns.map(({ key, width, shown }) => ({ key, width, shown }));

/** "task_250.code_115.-gstin_175": order, widths, and "-" for hidden. */
export const columnsToCookie = (list: ColumnSetting[]) => list.map((c) => `${c.shown ? "" : "-"}${c.key}_${c.width}`).join(".");

/**
 * Reads the cookie. Anything unreadable is skipped, and a column added to the
 * app later appears after the column it normally follows.
 */
export function readColumns<K extends string>(set: ColumnSet<K>, text: string | undefined): ColumnSetting<K>[] {
  const out: ColumnSetting<K>[] = [];
  for (const part of (text ?? "").split(".")) {
    const m = /^(-?)([a-z]+)_(\d{1,4})$/.exec(part);
    const known = m && set.columns.find((c) => c.key === m[2]);
    if (!known || out.some((c) => c.key === known.key)) continue;
    out.push({ key: known.key, width: clampWidth(Number(m[3])), shown: !m[1] });
  }
  if (!out.length) return usualColumns(set);
  set.columns.forEach((c, i) => {
    if (out.some((o) => o.key === c.key)) return;
    const before = i ? out.findIndex((o) => o.key === set.columns[i - 1].key) : -1;
    out.splice(before + 1, 0, { key: c.key, width: c.width, shown: c.shown });
  });
  const firstKey = set.columns[0].key;
  const first = out.find((c) => c.key === firstKey)!;
  return [{ ...first, shown: true }, ...out.filter((c) => c.key !== firstKey)];
}

/** Moves a column to another's place; the first column stays first. */
export function moveColumn<K extends string>(list: ColumnSetting<K>[], key: K, to: number): ColumnSetting<K>[] {
  const from = list.findIndex((c) => c.key === key);
  const at = Math.min(list.length - 1, Math.max(1, to));
  if (from < 1 || from === at) return list;
  const out = [...list];
  const [c] = out.splice(from, 1);
  out.splice(at, 0, c);
  return out;
}
