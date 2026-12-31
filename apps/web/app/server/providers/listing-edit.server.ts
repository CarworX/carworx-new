/** Loading a listing that its owner or manager may change (plan step C2). */
import { throwStatus } from "../../auth/http.server";
import type { SignedIn } from "../../auth/session.server";
import { privateHeaders } from "../../team/server";
import { stepUpIfHidden } from "../../team/two-step.server";
import { UUID } from "./forms";

export interface EditableListing {
  public_id: string;
  slug: string | null;
  organisation_id: string;
  display_name: string;
  description: string;
  status: "draft" | "submitted" | "live" | "suspended";
  mode: "fixed" | "mobile" | "both";
  metro: string;
  service_slug: string;
  branch_public_id: string | null;
}

/** 404 for everyone else, staff included: they can't change a listing. */
export async function loadEditable(
  request: Request,
  signedIn: SignedIn,
  address: string,
): Promise<EditableListing> {
  privateHeaders(signedIn.headers);
  if (!/^[a-z0-9-]{1,90}$/.test(address)) throwStatus(404, signedIn.headers);
  const db = signedIn.supabase;
  const listing = await db
    .from("listings")
    .select(
      "public_id, slug, organisation_id, display_name, description, status, mode, metro, service_slug, branch_public_id",
    )
    // Emails and drafts use the ID; an approved new name changes the slug.
    .eq(UUID.test(address) ? "public_id" : "slug", address)
    .maybeSingle<EditableListing>();
  if (listing.error !== null) throwStatus(503, signedIn.headers);
  if (listing.data === null) {
    await stepUpIfHidden(request, signedIn);
    throwStatus(404, signedIn.headers);
  }
  const member = await db
    .from("memberships")
    .select("role")
    .eq("organisation_id", listing.data.organisation_id)
    .eq("user_id", signedIn.user.id)
    .eq("status", "active")
    .in("role", ["owner", "manager"])
    .maybeSingle<{ role: string }>();
  if (member.error !== null) throwStatus(503, signedIn.headers);
  if (member.data === null) throwStatus(404, signedIn.headers);
  return listing.data;
}

export const editHref = (l: { slug: string | null; public_id: string }) =>
  `/my-business/listing/${l.slug ?? l.public_id}`;
