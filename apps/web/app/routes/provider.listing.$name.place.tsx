/**
 * /my-business/listing/:name/place: move, or change how far you travel (plan
 * step C2). Shows at once. A mobile base and distance stay private: the page
 * never prints them, only whether a pin is on file.
 */
import { useState } from "react";
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { METROS, parseStep } from "../onboarding/draft";
import { mapEnabled, mapReply } from "../onboarding/map-reply.server";
import { PinPicker, type GeoReply } from "../onboarding/PinPicker";
import {
  PROBLEM_TEXT,
  problemFrom,
  type Problem,
} from "../server/providers/forms";
import {
  editHref,
  loadEditable,
} from "../server/providers/listing-edit.server";
import kitCss from "../sites/onboarding/kit.css?url";
import applyCss from "../sites/onboarding/apply.css?url";
import extraCss from "../sites/onboarding/extra.css?url";
import "../team/setup.css";
import { Button, ButtonLink } from "../ui/Button";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.listing.$name.place";

export const meta: Route.MetaFunction = () => [
  { title: "Change your place · CarworX" },
];
export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: kitCss },
  { rel: "stylesheet", href: applyCss },
  { rel: "stylesheet", href: extraCss },
];
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const listing = await loadEditable(request, signedIn, params.name);
  if (listing.status !== "live" && listing.status !== "draft")
    return throwRedirect(editHref(listing), signedIn.headers);
  const db = signedIn.supabase;
  const [branch, area] = await Promise.all([
    listing.branch_public_id === null
      ? Promise.resolve({ data: null, error: null })
      : db
          .from("branches")
          .select("public_address")
          .eq("public_id", listing.branch_public_id)
          .maybeSingle<{ public_address: string }>(),
    listing.mode === "fixed"
      ? Promise.resolve({ data: null, error: null })
      : db
          .from("service_areas")
          .select("radius_km")
          .eq("listing_public_id", listing.public_id)
          .maybeSingle<{ radius_km: number }>(),
  ]);
  if (branch.error !== null || area.error !== null)
    throwStatus(503, signedIn.headers);
  return data(
    {
      csrf: context.security.csrfToken,
      name: listing.display_name,
      mode: listing.mode,
      metro: listing.metro,
      address: branch.data?.public_address ?? "",
      radius: Math.round(area.data?.radius_km ?? 20),
      back: editHref(listing),
      mapEnabled: mapEnabled(context.cloudflare.env),
    },
    { headers: signedIn.headers },
  );
}

const NONE: GeoReply = { problem: null, candidates: null, map: null };

export async function action({ request, params, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const listing = await loadEditable(request, signedIn, params.name);
  const form = await request.formData();
  const intent = field(form, "intent");
  if (intent === "locate" || intent === "map") {
    const { reply, status } = await mapReply(
      request,
      context.cloudflare.env,
      signedIn.user.id,
      form,
    );
    return data(
      { ...reply, failed: null },
      { status, headers: signedIn.headers },
    );
  }
  const fail = (failed: Problem) =>
    data(
      { ...NONE, failed },
      {
        status: failed === "unavailable" ? 503 : 400,
        headers: signedIn.headers,
      },
    );
  if (intent !== "save") return fail("invalid_input");
  // Without a new pin the one on file stays. The rest is checked as in the
  // application, so a stand-in point only satisfies that check.
  const moved = field(form, "pinLat") !== "";
  if (!moved) {
    form.set("pinLat", "-26");
    form.set("pinLng", "28");
    form.set("pinSource", "tap");
  }
  // The listing says how they work, never a hidden field.
  form.set("mode", listing.mode);
  // An older listing may have a metro that isn't in today's list.
  const metro = field(form, "metro");
  if (metro === listing.metro) form.set("metro", METROS[0]);
  const parsed = parseStep(form, "location", []);
  if (parsed === null) return fail("invalid_input");
  const pin = parsed["pin"] as { lat: number; lng: number; source: string };
  const { error } = await signedIn.supabase.rpc("set_listing_place", {
    p_listing: listing.public_id,
    p_metro: metro,
    p_address: parsed["public_address"],
    p_lat: moved ? pin.lat : null,
    p_lng: moved ? pin.lng : null,
    p_source: moved ? pin.source : null,
    p_radius_km: parsed["radius_km"],
  });
  if (error !== null) return fail(problemFrom(error));
  return throwRedirect(
    `/my-business/listing/${listing.public_id}?saved=place`,
    signedIn.headers,
  );
}

export default function EditPlace({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const [radius, setRadius] = useState(d.radius);
  const metros = (METROS as readonly string[]).includes(d.metro)
    ? METROS
    : [d.metro, ...METROS];
  return (
    <PublicShell>
      <div className="cx-setup-flow">
        <header className="cx-flow">
          <h1 className="cx-h1">Change your place</h1>
          <p className="cx-sub">
            {d.name} · <a href={d.back}>Edit your listing</a>
          </p>
        </header>
        {actionData?.failed ? (
          <StatusNote tone="err" title="That didn't work.">
            {PROBLEM_TEXT[actionData.failed]}
          </StatusNote>
        ) : null}
        <div className="cx-setup-card">
          {/* The picker's own forms can't sit inside this one; its hidden
              pin fields join by this form's id. */}
          <Form method="post" id="application-step" className="grid gap-4">
            <CsrfField token={d.csrf} />
            <input type="hidden" name="intent" value="save" />
            <div className="cx-field">
              <label htmlFor="place-metro">Metro or area</label>
              <select
                id="place-metro"
                name="metro"
                className="cx-input"
                defaultValue={d.metro}
              >
                {metros.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            {d.mode === "mobile" ? null : (
              <TextField
                label="Public address"
                name="address"
                defaultValue={d.address}
                required
                minLength={5}
                maxLength={300}
                autoComplete="street-address"
              />
            )}
            {d.mode === "fixed" ? null : (
              <div className="ob-range">
                <div className="row">
                  <label htmlFor="place-radius">
                    How far you&apos;ll travel
                  </label>
                  <output htmlFor="place-radius">{radius} km</output>
                </div>
                <input
                  type="range"
                  id="place-radius"
                  name="radiusKm"
                  min={1}
                  max={100}
                  value={radius}
                  onChange={(event) => {
                    setRadius(Number(event.target.value));
                  }}
                />
              </div>
            )}
          </Form>
          <PinPicker
            csrf={d.csrf}
            action={`${d.back}/place`}
            initial={null}
            mapEnabled={d.mapEnabled}
            title={d.mode === "mobile" ? "New starting point" : "New pin"}
            hint={
              d.mode === "mobile"
                ? "Only if you've moved. Customers never see your starting point or how far you travel."
                : "Only if you've moved. Leave it to keep the pin you have. Customers see it on your listing."
            }
            privateBase={d.mode === "mobile"}
          />
          {d.mode === "mobile" ? null : (
            <p className="type-caption">
              A new address or pin removes a &ldquo;Premises visited&rdquo;
              label, because nobody has checked the new place yet.
            </p>
          )}
          <div className="cx-actions">
            <Button
              type="submit"
              form="application-step"
              variant="primary"
              busy={busy}
            >
              Save place
            </Button>
            <ButtonLink href={d.back} variant="outline">
              Cancel
            </ButtonLink>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
