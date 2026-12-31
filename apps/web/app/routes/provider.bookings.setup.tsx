/**
 * /my-business/bookings/setup: what customers can book. Services and prices,
 * who or what does the work and when, days off, and travel for mobile work.
 * Owners and managers only; the database checks that again on every save.
 */
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { parseRand, randText } from "../enquiries/view";
import {
  copyMonday,
  parseHoursForm,
  readRows,
  rowsFromHours,
  type DayRow,
} from "../onboarding/hours";
import {
  bookingPage,
  managedBusinesses,
} from "../server/bookings/business.server";
import {
  KIND_TEXT,
  KINDS,
  notReady,
  type Kind,
} from "../server/bookings/setup";
import {
  BOOKING_PROBLEM_TEXT,
  bookingProblem,
  lengthText,
  parseIntIn,
  parseLocalTime,
  parseOptionalText,
  parseRange,
  parseText,
  problemStatus,
  rpc,
  UUID,
  when,
  type BookingProblem,
  type DbError,
} from "../server/bookings/shared";
import { Button, ButtonLink } from "../ui/Button";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { OpeningHoursEditor } from "../ui/OpeningHours";
import { PublicShell } from "../ui/public/PublicShell";
import { Switch } from "../ui/Switch";
import type { Route } from "./+types/provider.bookings.setup";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Services, prices and hours · CarworX" },
  { name: "robots", content: "noindex" },
];

const PATH = "/my-business/bookings/setup";

interface Offer {
  id: string;
  listing_public_id: string;
  name: string;
  pricing: "fixed" | "quote";
  price_minor: number | null;
  duration_minutes: number;
  buffer_minutes: number;
  resource_kind: Kind;
  active: boolean;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const db = signedIn.supabase;
  const { orgs, needsMfa } = await managedBusinesses(signedIn);
  const url = new URL(request.url);
  const org =
    orgs.find((o) => o === url.searchParams.get("org")) ?? orgs[0] ?? null;
  if (org === null) {
    if (needsMfa)
      throwRedirect(
        `/sign-in/security-code?returnTo=${encodeURIComponent(PATH)}`,
        signedIn.headers,
      );
    throwStatus(404, signedIn.headers);
  }
  const [names, listings, offers, resources, hours, closures, bands] =
    await Promise.all([
      db
        .from("organisations")
        .select("id, name")
        .in("id", orgs)
        .order("name")
        .overrideTypes<{ id: string; name: string }[], { merge: false }>(),
      db
        .from("listings")
        .select("public_id, display_name, mode, status")
        .eq("organisation_id", org)
        .order("created_at")
        .overrideTypes<
          {
            public_id: string;
            display_name: string;
            mode: "fixed" | "mobile" | "both";
            status: string;
          }[],
          { merge: false }
        >(),
      db
        .from("service_offers")
        .select(
          "id, listing_public_id, name, pricing, price_minor, duration_minutes, buffer_minutes, resource_kind, active",
        )
        .eq("organisation_id", org)
        .order("created_at")
        .overrideTypes<Offer[], { merge: false }>(),
      db
        .from("resources")
        .select("id, kind, name, capacity, mobile, active")
        .eq("organisation_id", org)
        .order("created_at")
        .overrideTypes<
          {
            id: string;
            kind: Kind;
            name: string;
            capacity: number;
            mobile: boolean;
            active: boolean;
          }[],
          { merge: false }
        >(),
      db
        .from("resource_hours")
        .select("resource_id, weekday, opens, closes")
        .eq("organisation_id", org)
        .overrideTypes<
          {
            resource_id: string;
            weekday: number;
            opens: string;
            closes: string;
          }[],
          { merge: false }
        >(),
      db
        .from("resource_closures")
        .select("id, resource_id, during, reason")
        .eq("organisation_id", org)
        .order("during")
        .overrideTypes<
          {
            id: string;
            resource_id: string;
            during: string;
            reason: string | null;
          }[],
          { merge: false }
        >(),
      db
        .from("travel_bands")
        .select("id, listing_public_id, up_to_km, travel_minutes, charge_minor")
        .eq("organisation_id", org)
        .order("up_to_km")
        .overrideTypes<
          {
            id: string;
            listing_public_id: string;
            up_to_km: number;
            travel_minutes: number;
            charge_minor: number;
          }[],
          { merge: false }
        >(),
    ]);
  if (
    names.error !== null ||
    listings.error !== null ||
    offers.error !== null ||
    resources.error !== null ||
    hours.error !== null ||
    closures.error !== null ||
    bands.error !== null
  )
    throwStatus(503, signedIn.headers);
  const now = Date.now();
  const bays = resources.data.map((r) => {
    const mine = hours.data.filter((h) => h.resource_id === r.id);
    return {
      ...r,
      hours: mine.length,
      // One pair of times a day: the editor has no lunch break yet.
      rows: rowsFromHours(
        mine.map((h) => ({
          day: h.weekday,
          opens: h.opens.slice(0, 5),
          closes: h.closes.slice(0, 5),
        })),
      ),
      closures: closures.data
        .filter((c) => c.resource_id === r.id)
        .map((c) => ({ ...c, ...parseRange(c.during) }))
        .filter((c) => Date.parse(c.end) > now)
        .map((c) => ({
          id: c.id,
          text: `${when(c.start)} to ${when(c.end)}`,
          reason: c.reason,
        })),
    };
  });
  return data(
    {
      csrf: context.security.csrfToken,
      org,
      orgs: names.data,
      listings: listings.data.map((l) => ({
        id: l.public_id,
        name: l.display_name,
        mobile: l.mode !== "fixed",
      })),
      offers: offers.data.map((o) => {
        const listing = listings.data.find(
          (l) => l.public_id === o.listing_public_id,
        );
        return {
          ...o,
          missing: notReady(
            { pricing: o.pricing, kind: o.resource_kind, active: o.active },
            listing && {
              mode: listing.mode,
              live: listing.status === "live",
              bands: bands.data.filter(
                (b) => b.listing_public_id === listing.public_id,
              ).length,
            },
            bays,
          ),
        };
      }),
      resources: bays,
      bands: bands.data.map((b) => ({
        id: b.id,
        text: `Up to ${String(b.up_to_km)} km: ${lengthText(b.travel_minutes)} there and back, ${b.charge_minor === 0 ? "no charge" : randText(b.charge_minor)}`,
        listing:
          listings.data.length > 1
            ? (listings.data.find((l) => l.public_id === b.listing_public_id)
                ?.display_name ?? null)
            : null,
      })),
      saved: url.searchParams.has("saved"),
    },
    { headers: signedIn.headers },
  );
}

interface Reply {
  problem: BookingProblem | null;
  /** The hours form drawn again with what was typed. */
  hours: {
    resource: string;
    rows: DayRow[];
    problems: Record<number, string>;
    version: string;
  } | null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const signedIn = await bookingPage(request, context.security);
  const form = await request.formData();
  const fail = (problem: BookingProblem) =>
    data<Reply>(
      { problem, hours: null },
      { status: problemStatus(problem), headers: signedIn.headers },
    );
  const org = field(form, "org");
  if (!UUID.test(org)) return fail("invalid_input");
  const db = signedIn.supabase;
  const intent = field(form, "intent");
  const id = field(form, "id");
  if (id !== "" && !UUID.test(id)) return fail("invalid_input");
  let error: DbError | null;
  let at: "services" | "work" | "travel";

  switch (intent) {
    case "offer": {
      at = "services";
      const listing = field(form, "listing");
      const name = parseText(form, "name", 2, 80);
      const pricing = field(form, "pricing");
      const price =
        pricing === "fixed" ? parseRand(field(form, "price")) : null;
      const duration = parseIntIn(form, "duration", 15, 1440);
      const buffer = parseIntIn(form, "buffer", 0, 240);
      const kind = field(form, "kind");
      if (
        !UUID.test(listing) ||
        name === null ||
        (pricing !== "fixed" && pricing !== "quote") ||
        (pricing === "fixed" && price === null) ||
        duration === null ||
        duration % 15 !== 0 ||
        buffer === null ||
        buffer % 5 !== 0 ||
        !KINDS.includes(kind as Kind)
      )
        return fail("invalid_input");
      ({ error } = await rpc(db, "save_service_offer", {
        p_org: org,
        p_offer: id === "" ? null : id,
        p_listing: listing,
        p_name: name,
        p_pricing: pricing,
        p_price_minor: price,
        p_duration: duration,
        p_buffer: buffer,
        p_resource_kind: kind,
        p_active: field(form, "active") === "yes",
      }));
      break;
    }
    case "resource": {
      at = "work";
      const name = parseText(form, "name", 1, 80);
      const kind = field(form, "kind");
      const capacity = parseIntIn(form, "capacity", 1, 50);
      if (name === null || !KINDS.includes(kind as Kind) || capacity === null)
        return fail("invalid_input");
      ({ error } = await rpc(db, "save_resource", {
        p_org: org,
        p_resource: id === "" ? null : id,
        p_kind: kind,
        p_name: name,
        p_capacity: capacity,
        p_mobile: field(form, "mobile") === "yes",
        p_active: id === "" || field(form, "active") === "yes",
      }));
      break;
    }
    case "hours": {
      at = "work";
      const again = (
        rows: DayRow[],
        problems: Record<number, string>,
        status: number,
      ) =>
        data<Reply>(
          {
            problem: status === 200 ? null : "invalid_input",
            hours: {
              resource: id,
              rows,
              problems,
              version: crypto.randomUUID(),
            },
          },
          { status, headers: signedIn.headers },
        );
      if (field(form, "hoursAction") === "copy-monday")
        return again(copyMonday(readRows(form)), {}, 200);
      const parsed = parseHoursForm(form, { requireOpenDay: false });
      if (!parsed.ok) return again(parsed.rows, parsed.problems, 400);
      ({ error } = await rpc(db, "set_resource_hours", {
        p_org: org,
        p_resource: id === "" ? null : id,
        p_hours: parsed.hours.map((h) => ({
          weekday: h.day,
          opens: h.opens,
          closes: h.closes,
        })),
      }));
      break;
    }
    case "closure": {
      at = "work";
      const from = parseLocalTime(form, "from");
      const to = parseLocalTime(form, "to");
      const reason = parseOptionalText(form, "reason", 120);
      if (
        id === "" ||
        from === null ||
        to === null ||
        to <= from ||
        reason === false
      )
        return fail("invalid_input");
      ({ error } = await rpc(db, "add_resource_closure", {
        p_org: org,
        p_resource: id,
        p_from: from,
        p_to: to,
        p_reason: reason,
      }));
      break;
    }
    case "remove-closure":
      at = "work";
      if (id === "") return fail("invalid_input");
      ({ error } = await rpc(db, "remove_resource_closure", {
        p_org: org,
        p_closure: id,
      }));
      break;
    case "band": {
      at = "travel";
      const listing = field(form, "listing");
      const km = field(form, "km").trim().replace(",", ".");
      const minutes = parseIntIn(form, "minutes", 0, 240);
      const typed = field(form, "charge").trim();
      const charge =
        typed === "" || /^R?\s*0+$/i.test(typed) ? 0 : parseRand(typed);
      if (
        !UUID.test(listing) ||
        !/^\d{1,3}(\.\d)?$/.test(km) ||
        !(Number(km) > 0 && Number(km) <= 250) ||
        minutes === null ||
        minutes % 5 !== 0 ||
        charge === null
      )
        return fail("invalid_input");
      ({ error } = await rpc(db, "save_travel_band", {
        p_org: org,
        p_listing: listing,
        p_up_to_km: Number(km),
        p_minutes: minutes,
        p_charge_minor: charge,
      }));
      break;
    }
    case "remove-band":
      at = "travel";
      if (id === "") return fail("invalid_input");
      ({ error } = await rpc(db, "remove_travel_band", {
        p_org: org,
        p_band: id,
      }));
      break;
    default:
      return fail("invalid_input");
  }
  if (error !== null) return fail(bookingProblem(error));
  return throwRedirect(`${PATH}?org=${org}&saved=1#${at}`, signedIn.headers);
}

function Select({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value?: string | undefined;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <label className="cx-field">
      <span className="lbl">{label}</span>
      <select className="cx-input" name={name} defaultValue={value}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
const KIND_OPTIONS = KINDS.map((k) => ({ value: k, label: KIND_TEXT[k] }));

export default function BookingSetup({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const base = (intent: string, id = "") => (
    <>
      <CsrfField token={d.csrf} />
      <input type="hidden" name="org" value={d.org} />
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const save = (label = "Save", primary = false) => (
    <Button
      type="submit"
      size="sm"
      variant={primary ? "primary" : "outline"}
      busy={busy}
    >
      {label}
    </Button>
  );
  const listingOptions = d.listings.map((l) => ({
    value: l.id,
    label: l.name,
  }));
  const mobile = d.listings.filter((l) => l.mobile);
  const offerForm = (o: (typeof d.offers)[number] | null) => (
    <Form method="post" className="cx-replybox">
      {base("offer", o?.id)}
      {o !== null || d.listings.length === 1 ? (
        <input
          type="hidden"
          name="listing"
          value={o?.listing_public_id ?? d.listings[0]?.id ?? ""}
        />
      ) : (
        <Select label="Listing" name="listing" options={listingOptions} />
      )}
      <TextField
        label="Service"
        name="name"
        maxLength={80}
        defaultValue={o?.name}
        placeholder="Minor service"
        required
      />
      <Select
        label="How it's priced"
        name="pricing"
        value={o?.pricing}
        options={[
          { value: "fixed", label: "Set price, paid when booking" },
          { value: "quote", label: "You quote first" },
        ]}
      />
      <TextField
        label="Set price in rand"
        name="price"
        inputMode="decimal"
        defaultValue={
          o === null || o.price_minor === null
            ? ""
            : (o.price_minor / 100).toFixed(2)
        }
        hint="Leave empty when you quote first."
      />
      <div className="cx-enq-prices">
        <TextField
          label="Minutes it takes"
          name="duration"
          type="number"
          min={15}
          max={1440}
          step={15}
          defaultValue={String(o?.duration_minutes ?? 60)}
          required
        />
        <TextField
          label="Minutes to clean up after"
          name="buffer"
          type="number"
          min={0}
          max={240}
          step={5}
          defaultValue={String(o?.buffer_minutes ?? 0)}
          required
        />
      </div>
      <Select
        label="Who or what does it"
        name="kind"
        value={o?.resource_kind}
        options={KIND_OPTIONS}
      />
      <Switch
        label="Customers can book this"
        name="active"
        defaultChecked={o?.active ?? true}
      />
      <div>{save(o === null ? "Add service" : "Save", o === null)}</div>
    </Form>
  );
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="setup-h">
        <h1 id="setup-h" className="cx-h1">
          Services, prices and hours
        </h1>
        <p className="cx-sub">
          What customers can book, and when.{" "}
          <a href="/my-business/bookings">All bookings</a>
        </p>
        {d.orgs.length > 1 ? (
          <nav aria-label="Your businesses" className="cx-tabs reviews">
            {d.orgs.map((o) => (
              <a
                key={o.id}
                href={`${PATH}?org=${o.id}`}
                aria-current={o.id === d.org ? "true" : undefined}
              >
                {o.name}
              </a>
            ))}
          </nav>
        ) : null}
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't save.">
            {BOOKING_PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        ) : d.saved && !actionData ? (
          <StatusNote tone="ok" title="Saved." />
        ) : null}

        <section id="services" className="cx-card cx-flow" aria-labelledby="s1">
          <h2 id="s1" className="cx-h3">
            1. Services and prices
          </h2>
          {d.listings.length === 0 ? (
            <>
              <p className="type-body">You need a listing first.</p>
              <div>
                <ButtonLink href="/list-your-business" size="sm">
                  List your business
                </ButtonLink>
              </div>
            </>
          ) : (
            <>
              {d.offers.map((o) => (
                <details key={o.id} className="cx-edit" data-offer={o.id}>
                  <summary>
                    {o.name} ·{" "}
                    {o.price_minor === null
                      ? "quote first"
                      : randText(o.price_minor)}{" "}
                    · {lengthText(o.duration_minutes)}
                    {o.active ? "" : " · off"}
                  </summary>
                  {offerForm(o)}
                </details>
              ))}
              {d.offers
                .filter((o) => o.missing !== null)
                .map((o) => (
                  <StatusNote
                    key={o.id}
                    tone="warn"
                    title={`${o.name} can't be booked yet.`}
                  >
                    {o.missing}
                  </StatusNote>
                ))}
              <details className="cx-edit" open={d.offers.length === 0}>
                <summary>Add a service</summary>
                {offerForm(null)}
              </details>
            </>
          )}
        </section>

        <section id="work" className="cx-card cx-flow" aria-labelledby="s2">
          <h2 id="s2" className="cx-h3">
            2. Who does the work, and when
          </h2>
          <p className="cx-small">
            Add each bay, team or person that can take a booking. Public
            holidays are closed for you.
          </p>
          {d.resources.map((r) => {
            const again =
              actionData?.hours?.resource === r.id ? actionData.hours : null;
            return (
              <details
                key={r.id}
                className="cx-edit"
                data-resource={r.id}
                open={again !== null || r.hours === 0}
              >
                <summary>
                  {r.name} · {r.capacity} at a time
                  {r.active ? "" : " · off"}
                  {r.hours === 0 ? " · no hours yet" : ""}
                </summary>
                <Form method="post" className="cx-replybox">
                  {base("hours", r.id)}
                  <OpeningHoursEditor
                    key={again?.version ?? "saved"}
                    rows={again?.rows ?? r.rows}
                    problems={again?.problems}
                    legend={`Weekly hours for ${r.name}`}
                    hint={
                      r.hours === 0
                        ? "These are common hours to start from. Nothing is open until you save."
                        : "Customers can only book inside these hours."
                    }
                  />
                  <div>{save("Save hours", r.hours === 0)}</div>
                </Form>
                <div className="cx-replybox">
                  <h3 className="cx-h3">Days off</h3>
                  {r.closures.length === 0 ? (
                    <p className="cx-small">None planned.</p>
                  ) : null}
                  {r.closures.map((c) => (
                    <Form key={c.id} method="post" className="cx-actions">
                      {base("remove-closure", c.id)}
                      <span>
                        {c.text}
                        {c.reason === null ? "" : ` · ${c.reason}`}
                      </span>
                      {save("Remove")}
                    </Form>
                  ))}
                  <Form method="post" className="cx-flow">
                    {base("closure", r.id)}
                    <div className="cx-enq-prices">
                      <TextField
                        label="Closed from"
                        name="from"
                        type="datetime-local"
                        required
                      />
                      <TextField
                        label="Open again at"
                        name="to"
                        type="datetime-local"
                        required
                      />
                    </div>
                    <TextField
                      label="Reason (optional)"
                      name="reason"
                      maxLength={120}
                      hint="Only your team sees this. Bookings already made stay in place."
                    />
                    <div>{save("Add days off")}</div>
                  </Form>
                </div>
                <Form method="post" className="cx-replybox">
                  {base("resource", r.id)}
                  <h3 className="cx-h3">Details</h3>
                  <TextField
                    label="Name"
                    name="name"
                    maxLength={80}
                    defaultValue={r.name}
                    required
                  />
                  <Select
                    label="Kind"
                    name="kind"
                    value={r.kind}
                    options={KIND_OPTIONS}
                  />
                  <TextField
                    label="Cars at the same time"
                    name="capacity"
                    type="number"
                    min={1}
                    max={50}
                    defaultValue={String(r.capacity)}
                    required
                  />
                  <Switch
                    label="Travels to customers"
                    name="mobile"
                    defaultChecked={r.mobile}
                  />
                  <Switch
                    label="Takes bookings"
                    name="active"
                    defaultChecked={r.active}
                  />
                  <div>{save()}</div>
                </Form>
              </details>
            );
          })}
          <details className="cx-edit" open={d.resources.length === 0}>
            <summary>Add a bay, team or person</summary>
            <Form method="post" className="cx-replybox">
              {base("resource")}
              <TextField
                label="Name"
                name="name"
                maxLength={80}
                placeholder="Bay 1"
                required
              />
              <Select label="Kind" name="kind" options={KIND_OPTIONS} />
              <TextField
                label="Cars at the same time"
                name="capacity"
                type="number"
                min={1}
                max={50}
                defaultValue="1"
                required
              />
              <Switch label="Travels to customers" name="mobile" />
              <div>{save("Add", true)}</div>
            </Form>
          </details>
        </section>

        {mobile.length > 0 ? (
          <section id="travel" className="cx-card cx-flow" aria-labelledby="s3">
            <h2 id="s3" className="cx-h3">
              3. How far you travel
            </h2>
            <p className="cx-small">
              Distances are in a straight line. You confirm the real travel time
              before you accept each job.
            </p>
            {d.bands.map((b) => (
              <Form key={b.id} method="post" className="cx-actions">
                {base("remove-band", b.id)}
                <span>
                  {b.text}
                  {b.listing === null ? "" : ` · ${b.listing}`}
                </span>
                {save("Remove")}
              </Form>
            ))}
            <Form method="post" className="cx-replybox">
              {base("band")}
              {mobile.length === 1 ? (
                <input type="hidden" name="listing" value={mobile[0]?.id} />
              ) : (
                <Select
                  label="Listing"
                  name="listing"
                  options={mobile.map((l) => ({ value: l.id, label: l.name }))}
                />
              )}
              <div className="cx-enq-prices">
                <TextField
                  label="Up to how many km"
                  name="km"
                  inputMode="decimal"
                  required
                />
                <TextField
                  label="Travel minutes, there and back"
                  name="minutes"
                  type="number"
                  min={0}
                  max={240}
                  step={5}
                  required
                />
              </div>
              <TextField
                label="Charge in rand (optional)"
                name="charge"
                inputMode="decimal"
              />
              <div>{save("Add distance")}</div>
            </Form>
          </section>
        ) : null}
      </section>
    </PublicShell>
  );
}
