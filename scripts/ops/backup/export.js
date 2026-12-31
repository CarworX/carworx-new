/**
 * BK-1: copies a hosted project (every table and Storage object) into a folder,
 * with a manifest of counts and hashes. It only reads. See
 * planning/runbooks/backup-and-pause.md section 2.
 *
 *   BACKUP_DB_URL=… BACKUP_API_URL=… BACKUP_STORAGE_KEY=… \
 *     node scripts/ops/backup/export.js <empty folder>
 *
 * The folder is NOT encrypted: encrypt it before it leaves the machine.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

import {
  DISCOVER_SEQUENCES_SQL,
  DISCOVER_TABLES_SQL,
  SCHEMAS,
  assertManifestCovers,
  classify,
  inventorySql,
} from "./coverage.js";

const sha = (data) => createHash("sha256").update(data).digest("hex");
const schemas = SCHEMAS.map((s) => `'${s}'`).join(", ");

/**
 * What the login can do. A backup login must read every row (RLS included)
 * and change nothing.
 */
export const LOGIN_SQL = `select jsonb_build_object(
  'super', r.rolsuper, 'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb,
  'bypassrls', r.rolbypassrls,
  'writes', (select coalesce(jsonb_agg(n.nspname || '.' || c.relname order by 1), '[]')
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname in (${schemas})
      and (has_table_privilege(c.oid, 'insert, update, delete, truncate')
        or has_any_column_privilege(c.oid, 'insert, update'))))
  from pg_roles r where r.rolname = current_user;`;

export function assertReadOnly(login) {
  const problems = [
    login.super && "it is a superuser",
    login.createrole && "it can create roles",
    login.createdb && "it can create databases",
    !login.bypassrls && "row security would hide rows from it",
    login.writes.length > 0 &&
      "it can change " + login.writes.slice(0, 5).join(", "),
  ].filter(Boolean);
  if (problems.length > 0)
    throw new Error(
      "BK-1: refusing this database login: " + problems.join("; "),
    );
}

const OBJECTS_SQL = `select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket_id, 'name', name,
  'owner', owner, 'owner_id', owner_id, 'user_metadata', user_metadata,
  'mimetype', coalesce(metadata->>'mimetype', 'application/octet-stream'),
  'size', (metadata->>'size')::bigint)
  order by bucket_id, name), '[]') from storage.objects;`;

/** Errors name the stage only: database output can hold personal data. */
export function tools(env) {
  const options = {
    env: { ...env, PGOPTIONS: "-c default_transaction_read_only=on" },
  };
  const bin = (name) => (env.PG_BIN ? join(env.PG_BIN, name) : name);
  const psqlArgs = ["-XAtq", "-v", "ON_ERROR_STOP=1", env.BACKUP_DB_URL];
  return {
    run(stage, tool, args, input) {
      const done = spawnSync(bin(tool), args, {
        ...options,
        input,
        maxBuffer: 1024 ** 3,
        timeout: 30 * 60_000,
      });
      if (done.status !== 0) throw new Error("BK-1: " + stage + " failed");
      return done.stdout;
    },
    /** One moment in time, held open while everything is read from it. */
    async snapshot() {
      const holder = spawn(bin("psql"), psqlArgs, {
        ...options,
        stdio: ["pipe", "pipe", "ignore"],
      });
      const lines = createInterface({ input: holder.stdout });
      const id = new Promise((resolve, reject) => {
        lines.once("line", resolve);
        holder.once("exit", () => reject(new Error("BK-1: snapshot failed")));
        holder.once("error", () => reject(new Error("BK-1: snapshot failed")));
      });
      holder.stdin.write(
        "begin isolation level repeatable read read only;\nselect pg_export_snapshot();\n",
      );
      return { id: await id, close: () => holder.stdin.end("commit;\n") };
    },
    psqlArgs,
  };
}

export async function exportProject(env, out, io = tools(env), get = fetch) {
  for (const name of ["BACKUP_DB_URL", "BACKUP_API_URL", "BACKUP_STORAGE_KEY"])
    if (!env[name]) throw new Error("BK-1: " + name + " is not set");
  mkdirSync(out, { recursive: true, mode: 0o700 });
  if (readdirSync(out).length > 0)
    throw new Error("BK-1: the output folder is not empty");
  chmodSync(out, 0o700);
  const snapshot = await io.snapshot();
  try {
    const query = (stage, statement) =>
      String(
        io.run(
          stage,
          "psql",
          io.psqlArgs,
          "begin isolation level repeatable read read only;\n" +
            `set transaction snapshot '${snapshot.id}';\n${statement}\ncommit;\n`,
        ),
      ).trim();
    const json = (stage, statement) => JSON.parse(query(stage, statement));
    assertReadOnly(json("login", LOGIN_SQL));

    const plan = classify(json("discover-tables", DISCOVER_TABLES_SQL));
    const sequences = json("discover-sequences", DISCOVER_SEQUENCES_SQL);
    const tables = Object.fromEntries(
      [...plan.export, ...plan.objects].map((table) => {
        const rows = query("inventory " + table, inventorySql(table));
        return [table, { count: JSON.parse(rows).length, sha256: sha(rows) }];
      }),
    );
    assertManifestCovers(plan, tables);

    const manifest = {
      version: 2,
      complete: true,
      postgres: query("server-version", "show server_version;"),
      exportStarted: new Date().toISOString(),
      plan,
      sequences,
      tables,
      dumpedTables: plan.export.filter((t) => tables[t].count > 0),
      storageObjects: json("objects", OBJECTS_SQL).map((object, index) => ({
        ...object,
        path: "object-" + index,
      })),
      payloads: {},
    };
    const migrations = query(
      "migrations",
      "select coalesce(jsonb_agg(to_jsonb(t) order by version), '[]') from supabase_migrations.schema_migrations t;",
    );
    manifest.migrations = {
      sha256: sha(migrations),
      count: JSON.parse(migrations).length,
    };
    const save = (name, bytes) => {
      writeFileSync(join(out, name), bytes, { mode: 0o600 });
      manifest.payloads[name] = { bytes: bytes.length, sha256: sha(bytes) };
    };
    save(
      "database.dump",
      io.run("dump", "pg_dump", [
        "--format=custom",
        "--data-only",
        "--snapshot=" + snapshot.id,
        ...[...manifest.dumpedTables, ...sequences].flatMap((t) => ["-t", t]),
        env.BACKUP_DB_URL,
      ]),
    );
    for (const object of manifest.storageObjects) {
      const url = new URL(
        "/storage/v1/object/" +
          encodeURIComponent(object.bucket) +
          "/" +
          object.name.split("/").map(encodeURIComponent).join("/"),
        env.BACKUP_API_URL,
      );
      const response = await get(url, {
        headers: {
          apikey: env.BACKUP_STORAGE_KEY,
          Authorization: "Bearer " + env.BACKUP_STORAGE_KEY,
        },
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok)
        throw new Error(
          "BK-1: download " + object.path + " HTTP " + response.status,
        );
      const bytes = Buffer.from(await response.arrayBuffer());
      if (object.size !== null && bytes.length !== object.size)
        throw new Error("BK-1: " + object.path + " is not the recorded size");
      save(object.path, bytes);
    }
    manifest.exportFinished = new Date().toISOString();
    writeFileSync(
      join(out, "manifest.tmp"),
      JSON.stringify(manifest, null, 2),
      { mode: 0o600 },
    );
    // Written last: a folder without manifest.json is not a backup.
    renameSync(join(out, "manifest.tmp"), join(out, "manifest.json"));
    return manifest;
  } finally {
    snapshot.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2];
  try {
    if (!out) throw new Error("BK-1: name an empty output folder");
    const manifest = await exportProject(process.env, out);
    console.log(
      JSON.stringify({
        status: "exported",
        encrypted: false,
        tables: Object.keys(manifest.tables).length,
        storageObjects: manifest.storageObjects.length,
      }),
    );
  } catch (error) {
    console.error(
      error instanceof Error && error.message.startsWith("BK-1:")
        ? error.message
        : "BK-1: export failed",
    );
    process.exitCode = 1;
  }
}
