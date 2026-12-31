/** /account/saved: the businesses this person saved. Nobody else can see it. */
import { data } from "react-router";

import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { cardHours } from "../server/catalogue/card-hours";
import {
  CatalogueUnavailable,
  listingsByIds,
} from "../server/catalogue/public";
import {
  changeSaved,
  SAVED_STATUS,
  savedIds,
  type SavedResult,
} from "../server/saved.server";
import { ListingCard } from "../sites/ListingCard";
import { SITES_LINKS, SitesShell } from "../sites/SitesShell";
import { Button, ButtonLink } from "../ui/Button";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/account.saved";

export const meta: Route.MetaFunction = () => [
  { title: "Saved businesses · CarworX" },
  { name: "robots", content: "noindex" },
];

export const links: Route.LinksFunction = () => [...SITES_LINKS];

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const ids = await savedIds(signedIn.supabase);
  if (ids === null) throwStatus(503, signedIn.headers);
  // From a heart pressed before signing in. Opening a link never saves
  // anything by itself: the page asks.
  const add = new URL(request.url).searchParams.get("add");
  const adding = add !== null && !ids.includes(add) ? add : null;
  try {
    const [items, offered] = await Promise.all([
      listingsByIds(signedIn.config, ids),
      adding ? listingsByIds(signedIn.config, [adding]) : [],
    ]);
    const hours = await cardHours(
      context.cloudflare.env,
      items.map((item) => item.public_id),
    );
    const one = offered[0];
    return data(
      {
        items: items.map((item) => ({
          ...item,
          hours: hours.get(item.public_id),
        })),
        hidden: ids.length - items.length,
        offer: one ? { id: one.public_id, name: one.display_name } : null,
        now: new Date().toISOString(),
        csrf: context.security.csrfToken,
      },
      { headers: signedIn.headers },
    );
  } catch (error) {
    if (!(error instanceof CatalogueUnavailable)) throw error;
    return throwStatus(503, signedIn.headers);
  }
}

/** Without scripts, a heart posts here and lands on the list. */
export async function action({ request, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const form = await request.formData();
  const result =
    form.get("intent") === "remove-unlisted"
      ? await removeUnlisted(signedIn.supabase, signedIn.config)
      : await changeSaved(signedIn.supabase, form);
  if (result === "done") throwRedirect("/account/saved", signedIn.headers);
  return data(
    { problem: PROBLEM[result] },
    { status: SAVED_STATUS[result], headers: signedIn.headers },
  );
}

/** Saved businesses that aren't listed can't show a heart of their own. */
async function removeUnlisted(
  db: Parameters<typeof savedIds>[0],
  config: Parameters<typeof listingsByIds>[0],
): Promise<SavedResult> {
  const ids = await savedIds(db);
  if (ids === null) return "failed";
  try {
    const live = new Set(
      (await listingsByIds(config, ids)).map((l) => l.public_id),
    );
    for (const id of ids.filter((i) => !live.has(i))) {
      const form = new FormData();
      form.set("listing", id);
      form.set("intent", "remove");
      const result = await changeSaved(db, form);
      if (result !== "done") return result;
    }
    return "done";
  } catch (error) {
    if (!(error instanceof CatalogueUnavailable)) throw error;
    return "failed";
  }
}

const PROBLEM: Record<Exclude<SavedResult, "done">, string> = {
  full: "Your list is full at 200. Remove one first.",
  gone: "That business isn't listed right now.",
  invalid: "That didn't work. Please try again.",
  failed: "That didn't work. Please try again.",
};

export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export default function SavedBusinesses({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { items, hidden, offer, now, csrf } = loaderData;
  return (
    <SitesShell>
      <h1 className="cx-h1">Saved businesses</h1>
      <p className="cx-sub">Only you can see this list.</p>
      {actionData ? <StatusNote tone="err" title={actionData.problem} /> : null}
      {offer ? (
        <form method="post" action="/account/saved" className="cx-empty mb-6">
          <CsrfField token={csrf} />
          <input type="hidden" name="listing" value={offer.id} />
          <h2>Save {offer.name}?</h2>
          <div className="cx-actions">
            <Button type="submit" name="intent" value="save" variant="primary">
              Save it
            </Button>
          </div>
        </form>
      ) : null}
      {items.length > 0 ? (
        <div className="cx-lgrid">
          {items.map((item) => (
            <div key={item.public_id} className="grid content-start gap-2">
              <ListingCard
                listing={item}
                hours={item.hours}
                now={new Date(now)}
              />
              {/* Without scripts a heart can't know it's already on. */}
              <noscript>
                <form method="post" action="/account/saved">
                  <CsrfField token={csrf} />
                  <input type="hidden" name="listing" value={item.public_id} />
                  <Button type="submit" name="intent" value="remove">
                    Remove {item.display_name}
                  </Button>
                </form>
              </noscript>
            </div>
          ))}
        </div>
      ) : offer ? null : (
        <div className="cx-empty center">
          <h2>Nothing saved yet.</h2>
          <p>Tap the heart on a business to keep it here.</p>
          <ButtonLink href="/search" variant="primary">
            Find a service
          </ButtonLink>
        </div>
      )}
      {hidden > 0 ? (
        <p className="cx-small">
          {hidden === 1
            ? "1 saved business isn't listed right now."
            : `${String(hidden)} saved businesses aren't listed right now.`}{" "}
          They come back here if they&rsquo;re listed again.
        </p>
      ) : null}
      {hidden > 0 ? (
        <form method="post" action="/account/saved">
          <CsrfField token={csrf} />
          <Button type="submit" name="intent" value="remove-unlisted">
            Remove {hidden === 1 ? "it" : "them"} from my list
          </Button>
        </form>
      ) : null}
    </SitesShell>
  );
}
