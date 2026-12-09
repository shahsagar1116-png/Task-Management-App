// Unit tests for the role ticks. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PERMISSIONS, defaultPermission, roleTicks } from "../src/lib/permissions.ts";
import { ROLE_ACCESS, accessFor } from "../src/lib/role-access.ts";

test("screen list matches the database list", () => {
  const sql = fs.readFileSync(new URL("../supabase/migrations/0013_role_permissions.sql", import.meta.url), "utf8");
  const block = sql.slice(sql.indexOf("permission_keys()"), sql.indexOf("$$;", sql.indexOf("permission_keys()")));
  const keys = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(keys, [...PERMISSIONS]);
});

test("starting ticks are the old rules", () => {
  const m = roleTicks("manager", []);
  assert.equal(m.has("clients_archive"), false);
  assert.equal(m.has("tasks_archive"), false);
  assert.equal(m.size, PERMISSIONS.length - 2);
  assert.equal(roleTicks("staff", []).size, 0);
  assert.equal(roleTicks("partner", [{ role: "partner", permission: "tasks_all", allowed: false }]).size, PERMISSIONS.length);
  assert.equal(defaultPermission("staff", "clients_export"), false);
});

test("saved ticks win, and giving work needs seeing all tasks", () => {
  const s = roleTicks("staff", [
    { role: "staff", permission: "clients_export", allowed: true },
    { role: "staff", permission: "tasks_assign", allowed: true },
  ]);
  assert.equal(s.has("clients_export"), true);
  assert.equal(s.has("tasks_assign"), false);
  const m = roleTicks("manager", [{ role: "manager", permission: "tasks_all", allowed: false }]);
  assert.equal(m.has("tasks_assign"), false);
});

test("every permission has a row in the table, and labels follow ticks", () => {
  const rows = ROLE_ACCESS.flatMap((g) => g.rows);
  for (const p of PERMISSIONS) assert.ok(rows.some((r) => r.perm === p), p);
  const all = rows.find((r) => r.perm === "tasks_all");
  assert.equal(accessFor(all, "staff", new Set()), "Own tasks only");
  assert.equal(accessFor(all, "staff", new Set(["tasks_all"])), true);
});
