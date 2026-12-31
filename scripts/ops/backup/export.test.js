import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  LOGIN_SQL,
  assertReadOnly,
  connection,
  exportProject,
  objectPath,
  tools,
} from "./export.js";

const reader = {
  super: false,
  createrole: false,
  createdb: false,
  replication: false,
  bypassrls: true,
  roles: [],
  writes: [],
  creates: [],
};
const env = {
  BACKUP_DB_URL: "postgresql://reader@db.example.test/postgres",
  BACKUP_API_URL: "https://db.example.test",
  BACKUP_STORAGE_KEY: "synthetic",
};
const fake = (login = reader) => ({
  psqlArgs: [],
  snapshot: () => Promise.resolve({ id: "1-1", close: () => {} }),
  run(stage, tool) {
    if (tool === "pg_dump") return Buffer.from("dump");
    if (stage === "login") return JSON.stringify(login);
    if (stage === "discover-tables")
      return JSON.stringify(["public.listings", "private.mfa_stepups"]);
    if (stage === "server-version") return "17.0";
    if (stage === "objects")
      return JSON.stringify([{ bucket: "covers", name: "a b.png", size: 3 }]);
    if (stage.startsWith("inventory ")) return '[{"a":1}]';
    return "[]";
  },
});
const folder = () => mkdtempSync(join(tmpdir(), "bk1-"));

test("a login that could change data, or miss rows, is refused", () => {
  assertReadOnly(reader);
  for (const bad of [
    { super: true },
    { createrole: true },
    { bypassrls: false },
    { replication: true },
    { roles: ["postgres"] },
    { writes: ["public.listings"] },
    { creates: ["public"] },
  ])
    assert.throws(() => assertReadOnly({ ...reader, ...bad }), /refusing/);
  assert.match(LOGIN_SQL, /pg_has_role\(current_user, m\.oid, 'MEMBER'\)/);
});

test("exports rows and object bytes, with the manifest last", async () => {
  const out = folder();
  const urls = [];
  const manifest = await exportProject(env, out, fake(), (url) => {
    urls.push(String(url));
    return Promise.resolve(new Response("png"));
  });
  assert.deepEqual(urls, [
    "https://db.example.test/storage/v1/object/covers/a%20b.png",
  ]);
  assert.deepEqual(manifest.plan.ephemeral, ["private.mfa_stepups"]);
  assert.equal(manifest.tables["public.listings"].count, 1);
  assert.equal(readFileSync(join(out, "object-0"), "utf8"), "png");
  assert.deepEqual(Object.keys(manifest.payloads), [
    "database.dump",
    "object-0",
  ]);
  assert.ok(existsSync(join(out, "manifest.json")));
});

test("a missing object or a writing login leaves no manifest", async () => {
  for (const [io, status] of [
    [fake(), 404],
    [fake({ ...reader, writes: ["auth.users"] }), 200],
  ]) {
    const out = folder();
    await assert.rejects(
      exportProject(env, out, io, () =>
        Promise.resolve(new Response("png", { status })),
      ),
      /BK-1/,
    );
    assert.ok(!existsSync(join(out, "manifest.json")));
  }
  const used = folder();
  writeFileSync(join(used, "old"), "");
  await assert.rejects(exportProject(env, used, fake()), /not empty/);
});

test("the password and the Storage key stay where they belong", () => {
  assert.deepEqual(
    connection("postgresql://r:p%40ss@db.example.test/postgres"),
    {
      url: "postgresql://r@db.example.test/postgres",
      password: "p@ss",
    },
  );
  const io = tools({ BACKUP_DB_URL: "postgresql://r:secret@x.test/postgres" });
  assert.ok(![...io.psqlArgs, io.dbUrl].join(" ").includes("secret"));
  for (const name of ["../../../auth/v1/x", "a/./b", "a//b"])
    assert.throws(() => objectPath("covers", name), /safely/);
  assert.equal(
    objectPath("covers", "a b.png"),
    "/storage/v1/object/covers/a%20b.png",
  );
});
