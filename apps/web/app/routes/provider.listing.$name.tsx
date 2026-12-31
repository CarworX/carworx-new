/**
 * /my-business/listing/:name: change a listing (plan step C2). A new name or
 * description waits for an admin while the old words stay up; services change
 * at once. The database checks the role and the state again.
 */
import { data, Form, useNavigation } from "react-router";

import { businessHref } from "../addresses";
import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import {
  parseDescription,
  parseReason,
  PROBLEM_TEXT,
  problemFrom,
  SERVICE_OPTIONS,
  type Problem,
} from "../server/providers/forms";
import {
  editHref,
  loadEditable,
} from "../server/providers/listing-edit.server";
import { ObPicks } from "../sites/onboarding/kit";
import kitCss from "../sites/onboarding/kit.css?url";
import "../team/setup.css";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.listing.$name";

export const meta: Route.MetaFunction = () => [
  { title: "Edit your listing · CarworX" },
];
export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: kitCss },
];
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});

interface Edit {
  display_name: string;
  description: string;
  status: "waiting" | "returned";
  reason: string | null;
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const listing = await loadEditable(request, signedIn, params.name);
  const db = signedIn.supabase;
  const [edit, services, branch] = await Promise.all([
    db
      .from("listing_edits")
      .select("display_name, description, status, reason")
      .eq("listing_public_id", listing.public_id)
      .maybeSingle<Edit>(),
    db
      .from("listing_services")
      .select("service_slug")
      .eq("listing_public_id", listing.public_id)
      .order("position")
      .overrideTypes<{ service_slug: string }[], { merge: false }>(),
    listing.branch_public_id === null
      ? Promise.resolve({ data: null, error: null })
      : db
          .from("branches")
          .select("public_address")
          .eq("public_id", listing.branch_public_id)
          .maybeSingle<{ public_address: string }>(),
  ]);
  if (edit.error !== null || services.error !== null || branch.error !== null)
    throwStatus(503, signedIn.headers);
  const slugs = services.data.map((s) => s.service_slug);
  return data(
    {
      csrf: context.security.csrfToken,
      listing,
      edit: edit.data,
      // Listings from before the services list have only a main service.
      services: slugs.length > 0 ? slugs : [listing.service_slug],
      address: branch.data?.public_address ?? null,
      place: `${editHref(listing)}/place`,
      saved:
        (["words", "taken-back", "services", "place"] as const).find(
          (k) => new URL(request.url).searchParams.get("saved") === k,
        ) ?? null,
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const listing = await loadEditable(request, signedIn, params.name);
  const form = await request.formData();
  const intent = field(form, "intent");
  const typed = {
    name: field(form, "displayName").slice(0, 200),
    description: field(form, "description").slice(0, 2500),
  };
  const fail = (problem: Problem) =>
    data(
      { problem, typed: intent === "words" ? typed : null },
      {
        status: problem === "unavailable" ? 503 : 400,
        headers: signedIn.headers,
      },
    );
  let result: { error: { code?: string; message?: string } | null };
  let saved: string;
  if (intent === "words") {
    const name = parseReason(form, "displayName", 2, 160);
    const description = parseDescription(form);
    if (name === null || description === null) return fail("invalid_input");
    result = await signedIn.supabase.rpc("propose_listing_text", {
      p_listing: listing.public_id,
      p_display_name: name,
      p_description: description,
    });
    saved = "words";
  } else if (intent === "take-back") {
    result = await signedIn.supabase.rpc("withdraw_listing_text", {
      p_listing: listing.public_id,
    });
    saved = "taken-back";
  } else if (intent === "services") {
    const main = field(form, "main");
    const picked = form.getAll("services");
    // The main service is always one of them, and goes first.
    const all = [main, ...picked.filter((s) => s !== main)];
    if (!all.every((s) => SERVICE_OPTIONS.some((o) => o.slug === s)))
      return fail("invalid_input");
    result = await signedIn.supabase.rpc("set_listing_services", {
      p_listing: listing.public_id,
      p_services: all,
    });
    saved = "services";
  } else return fail("invalid_input");
  if (result.error !== null) return fail(problemFrom(result.error));
  return throwRedirect(`${editHref(listing)}?saved=${saved}`, signedIn.headers);
}

const SAVED = {
  words: [
    "Sent to an admin.",
    "Customers keep seeing the current words until we've checked the new ones. We'll email you.",
  ],
  "taken-back": ["Taken back.", "Your listing stays as it is."],
  services: ["Services saved.", "They're on your listing now."],
  place: ["Place saved.", "It's on your listing now."],
} as const;

export default function EditListing({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const { listing: l, edit } = d;
  const live = l.status === "live";
  const words = actionData?.typed ?? {
    name: edit?.display_name ?? l.display_name,
    description: edit?.description ?? l.description,
  };
  return (
    <PublicShell>
      <div className="cx-setup-flow">
        <header className="cx-flow">
          <h1 className="cx-h1">Edit your listing</h1>
          <p className="cx-sub">
            {l.display_name} · <a href="/my-business">Your business</a>
          </p>
        </header>
        {d.saved === "words" && !edit && !actionData ? (
          <StatusNote title="Nothing to check.">
            Those are the words customers already see.
          </StatusNote>
        ) : d.saved && !actionData ? (
          <StatusNote tone="ok" title={SAVED[d.saved][0]}>
            {live || d.saved === "taken-back"
              ? SAVED[d.saved][1]
              : "Customers will see it once your listing is live."}
          </StatusNote>
        ) : null}
        {actionData ? (
          <StatusNote tone="err" title="That didn't work.">
            {PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        ) : null}
        {l.status === "submitted" || l.status === "suspended" ? (
          <div className="cx-setup-card">
            <StatusNote
              title={
                l.status === "submitted"
                  ? "We're checking this listing."
                  : "This listing is suspended."
              }
            >
              You can change it again after that.
            </StatusNote>
          </div>
        ) : (
          <>
            {live ? (
              <section className="cx-setup-card" aria-labelledby="words-h">
                <h2 id="words-h" className="type-title">
                  Name and description
                </h2>
                {edit?.status === "waiting" ? (
                  <StatusNote tone="warn" title="Waiting for an admin.">
                    Customers still see &ldquo;{l.display_name}&rdquo; and the
                    old description.
                  </StatusNote>
                ) : edit?.status === "returned" ? (
                  <StatusNote tone="err" title="We couldn't use these words.">
                    {edit.reason}
                  </StatusNote>
                ) : (
                  <p className="type-body">
                    We check new words before customers see them. The current
                    ones stay up until then.
                  </p>
                )}
                <Form method="post" className="grid gap-4">
                  <CsrfField token={d.csrf} />
                  <TextField
                    key={`n-${words.name}`}
                    label="Business name"
                    name="displayName"
                    defaultValue={words.name}
                    required
                    minLength={2}
                    maxLength={160}
                  />
                  <div className="cx-field">
                    <label htmlFor="edit-description">What you do</label>
                    <textarea
                      key={`d-${words.description}`}
                      id="edit-description"
                      name="description"
                      className="cx-input"
                      defaultValue={words.description}
                      required
                      minLength={10}
                      maxLength={2000}
                      rows={4}
                    />
                  </div>
                  <div className="cx-actions">
                    <Button
                      type="submit"
                      name="intent"
                      value="words"
                      variant="primary"
                      busy={busy}
                    >
                      Send for a check
                    </Button>
                    {edit ? (
                      <Button
                        type="submit"
                        name="intent"
                        value="take-back"
                        variant="outline"
                        formNoValidate
                      >
                        Keep the current words
                      </Button>
                    ) : null}
                  </div>
                </Form>
              </section>
            ) : (
              <StatusNote title="Change the name and description on your business page.">
                <a href="/my-business">Your business</a> sends them for review.
              </StatusNote>
            )}
            <section className="cx-setup-card" aria-labelledby="services-h">
              <h2 id="services-h" className="type-title">
                Services
              </h2>
              <Form method="post" className="grid gap-4">
                <CsrfField token={d.csrf} />
                <input type="hidden" name="intent" value="services" />
                <div className="cx-field">
                  <label htmlFor="main-service">Main service</label>
                  <select
                    id="main-service"
                    name="main"
                    className="cx-input"
                    defaultValue={d.services[0]}
                  >
                    {SERVICE_OPTIONS.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <fieldset className="grid gap-2">
                  <legend className="type-label mb-2">
                    Everything you offer
                  </legend>
                  <ObPicks
                    name="services"
                    multiple
                    options={SERVICE_OPTIONS.map((s) => ({
                      value: s.slug,
                      label: s.label,
                    }))}
                    defaultValue={d.services}
                  />
                </fieldset>
                <div>
                  <Button type="submit" variant="primary" busy={busy}>
                    Save services
                  </Button>
                </div>
              </Form>
            </section>
            <section className="cx-setup-card" aria-labelledby="place-h">
              <h2 id="place-h" className="type-title">
                Place
              </h2>
              <p className="type-body">
                {d.address ? `${d.address} · ` : ""}
                {l.metro}
                {l.mode === "fixed" ? "" : " · you go to customers"}
              </p>
              <div>
                <a className="cx-tlink" href={d.place}>
                  Change your place
                </a>
              </div>
            </section>
            {live ? (
              <p>
                <a className="cx-tlink" href={businessHref(l)}>
                  See your public listing
                </a>
              </p>
            ) : null}
          </>
        )}
      </div>
    </PublicShell>
  );
}
