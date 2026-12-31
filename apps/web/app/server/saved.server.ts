/** A person's saved businesses (C3), always through their own session and RLS. */
import type { SupabaseClient } from "@supabase/supabase-js";

import { UUID } from "./providers/forms";

export const SAVED_MAX = 200;

/** Newest first. Null when the database can't be asked. */
export async function savedIds(db: SupabaseClient): Promise<string[] | null> {
  const found = await db
    .from("saved_listings")
    .select("listing_public_id")
    .order("created_at", { ascending: false })
    .order("listing_public_id")
    .limit(SAVED_MAX);
  if (found.error !== null) return null;
  const rows = found.data as { listing_public_id: string }[];
  return rows.map((row) => row.listing_public_id);
}

export type SavedResult = "done" | "full" | "gone" | "invalid" | "failed";

/** Saving twice, or removing what isn't there, is fine: the end state counts. */
export async function changeSaved(
  db: SupabaseClient,
  form: FormData,
): Promise<SavedResult> {
  const id = form.get("listing");
  const intent = form.get("intent");
  if (typeof id !== "string" || !UUID.test(id)) return "invalid";
  if (intent === "remove") {
    const { error } = await db
      .from("saved_listings")
      .delete()
      .eq("listing_public_id", id);
    return error === null ? "done" : "failed";
  }
  if (intent !== "save") return "invalid";
  const { error } = await db
    .from("saved_listings")
    .insert({ listing_public_id: id });
  if (error === null || error.code === "23505") return "done";
  if (error.code === "42501") return "gone";
  return error.message === "saved_limit" ? "full" : "failed";
}

export const SAVED_STATUS: Record<SavedResult, number> = {
  done: 200,
  full: 409,
  gone: 404,
  invalid: 400,
  failed: 503,
};
