import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { changeSaved } from "./saved.server";

const id = "5ea01000-0000-4000-8000-000000000001";
const form = (listing: string, intent: string) => {
  const f = new FormData();
  f.set("listing", listing);
  f.set("intent", intent);
  return f;
};
const db = (error: { code: string; message: string } | null) =>
  ({
    from: () => ({
      insert: () => Promise.resolve({ error }),
      delete: () => ({ eq: () => Promise.resolve({ error }) }),
    }),
  }) as unknown as SupabaseClient;

describe("changing the saved list", () => {
  it.each([
    [null, "done"],
    [{ code: "23505", message: "duplicate" }, "done"],
    [{ code: "42501", message: "row-level security" }, "gone"],
    [{ code: "P0001", message: "saved_limit" }, "full"],
    [{ code: "XX000", message: "synthetic" }, "failed"],
  ])("a save answered with %o is %s", async (error, result) => {
    expect(await changeSaved(db(error), form(id, "save"))).toBe(result);
  });

  it("refuses what the hearts never send", async () => {
    expect(await changeSaved(db(null), form("x", "save"))).toBe("invalid");
    expect(await changeSaved(db(null), form(id, "steal"))).toBe("invalid");
    expect(await changeSaved(db(null), form(id, "remove"))).toBe("done");
  });
});
