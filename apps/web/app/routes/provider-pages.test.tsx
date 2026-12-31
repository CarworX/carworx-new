import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminClaims, { loader as adminClaimsLoader } from "./admin.claims";
import ProviderPage, { loader as providerLoader } from "./provider";
import { action as claimAction } from "./provider.claim.$publicId";
import { action as getListedAction } from "./provider.get-listed.$step";

/**
 * Route loaders and actions with the account and database faked: what a claim
 * list calls a listing, and what the claim and send steps refuse. Real RLS
 * stays covered by integration/providers.test.ts.
 */
const mocks = vi.hoisted(() => ({
  requireSignedIn: vi.fn(),
  requireAdmin: vi.fn(),
}));
vi.mock("../auth/session.server", () => ({
  requireSignedIn: mocks.requireSignedIn,
}));
vi.mock("../server/providers/admin.server", () => ({
  requireAdmin: mocks.requireAdmin,
}));

const LIVE = "de3c1000-0000-4000-8000-000000000001";
const HIDDEN = "ab12cd34-0000-4000-8000-000000000002";
const context = { security: { csrfToken: "csrf-token-for-test" } };

/** A Supabase stand-in: every filter chains, each table returns its rows. */
function database(
  tables: Record<string, (filters: unknown[][]) => unknown[]>,
  rpc = vi.fn(() => Promise.resolve({ data: [], error: null })),
) {
  const from = vi.fn((table: string) => {
    const filters: unknown[][] = [];
    const query: unknown = new Proxy(
      {},
      {
        get: (_, name: string) =>
          name === "then"
            ? (done: (result: unknown) => unknown) =>
                done({ data: tables[table]?.(filters) ?? [], error: null })
            : (...args: unknown[]) => {
                filters.push([name, ...args]);
                return query;
              },
      },
    );
    return query;
  });
  return { from, rpc };
}

function session(supabase: ReturnType<typeof database>) {
  return {
    supabase,
    user: { id: "user-1", email: "sam@example.test" },
    headers: new Headers(),
    config: {
      supabaseUrl: "https://example.supabase.co",
      supabasePublishableKey: "publishable-key-for-test",
    },
  };
}

function args(path: string, params = {}, form?: Record<string, string>) {
  return {
    request: new Request(`https://carworx.test${path}`, {
      ...(form ? { method: "POST", body: new URLSearchParams(form) } : {}),
    }),
    params,
    context,
  } as never;
}

function render(Component: unknown, loaderData: unknown) {
  const Page = Component as (p: { loaderData: unknown }) => React.JSX.Element;
  const Stub = createRoutesStub([
    { path: "/", Component: () => <Page loaderData={loaderData} /> },
  ]);
  return renderToStaticMarkup(<Stub />).replace(/<!-- -->/g, "");
}

const claim = (id: string, listing: string) => ({
  id,
  listing_public_id: listing,
  organisation_id: "org-other",
  claimant_id: "someone",
  status: "approved",
  evidence_kind: "document",
  email_domain: null,
  created_at: "2026-11-16T08:00:00Z",
});

/** Only the listing the viewer may read comes back. */
const readable = () => [{ public_id: LIVE, display_name: "Shine Studio" }];

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("claim lists name the business", () => {
  it("/my-business: one public read; an unreadable listing keeps its short ID", async () => {
    const supabase = database({
      listing_claims: (filters) =>
        filters.some(([name]) => name === "neq")
          ? [claim("c-1", LIVE), claim("c-2", HIDDEN)]
          : [claim("c-3", LIVE), claim("c-4", HIDDEN)],
      listing_public: readable,
    });
    mocks.requireSignedIn.mockResolvedValue(session(supabase));
    const reply = await providerLoader(args("/my-business"));
    const h = render(ProviderPage, reply.data);
    expect(h).toContain("<b>Shine Studio</b>");
    expect(h).toContain("<b>listing ab12cd34</b>");
    expect(h).toContain("Shine Studio: approved");
    expect(h).toContain("Listing ab12cd34: approved");
    expect(h).not.toContain("de3c1000:");
    expect(
      supabase.from.mock.calls.filter(([t]) => t === "listing_public"),
    ).toHaveLength(1);
  });

  it("/admin/claims: one read for the page of claims", async () => {
    const supabase = database({
      listing_claims: () => [claim("c-1", LIVE), claim("c-2", HIDDEN)],
      listings: readable,
    });
    mocks.requireAdmin.mockResolvedValue(session(supabase));
    const reply = await adminClaimsLoader(args("/admin/claims"));
    const h = render(AdminClaims, reply.data);
    expect(h).toContain("Claim on Shine Studio");
    expect(h).toContain("Claim on listing ab12cd34");
    expect(
      supabase.from.mock.calls.filter(([t]) => t === "listings"),
    ).toHaveLength(1);
  });
});

describe("/list-your-business/claim/:name: posting to a listing that isn't there", () => {
  const post = (publicId: string) =>
    claimAction(
      args(
        `/list-your-business/claim/${publicId}`,
        { name: publicId },
        { intent: "submit", evidence: "business_email" },
      ),
    );
  const catalogue = (response: () => Response) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(response())),
    );
    const rpc = vi.fn(() =>
      Promise.resolve({ data: [], error: { code: "22P02" } }),
    );
    mocks.requireSignedIn.mockResolvedValue(
      session(database({}, rpc as never)),
    );
    return rpc;
  };

  it.each(["not-a-listing", HIDDEN])("%s is a 404", async (publicId) => {
    const rpc = catalogue(() => Response.json([]));
    await expect(post(publicId)).rejects.toMatchObject({
      init: { status: 404 },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stays a 503 when the catalogue can't be read", async () => {
    catalogue(() => new Response(null, { status: 500 }));
    await expect(post(LIVE)).rejects.toMatchObject({ init: { status: 503 } });
  });
});

describe("/list-your-business/check: both boxes are checked by the server", () => {
  const send = async (form: Record<string, string>) => {
    const rpc = vi.fn(() => Promise.resolve({ data: [], error: null }));
    mocks.requireSignedIn.mockResolvedValue(session(database({}, rpc)));
    const reply = await getListedAction(
      args(
        "/list-your-business/check",
        { step: "check" },
        { intent: "submit", ...form },
      ),
    ).catch((thrown: unknown) => thrown);
    return { reply, rpc };
  };

  it("refuses a send without the consent box", async () => {
    const { reply, rpc } = await send({ adult: "on", probing: "on" });
    expect(reply).toMatchObject({
      init: { status: 400 },
      data: { problem: "Please confirm the statements before you send this." },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends when both boxes are ticked", async () => {
    const { reply, rpc } = await send({ adult: "on", consent: "on" });
    expect((reply as Response).status).toBe(302);
    expect(rpc).toHaveBeenCalledOnce();
  });
});
