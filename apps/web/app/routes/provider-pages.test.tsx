import { beforeEach, describe, expect, it, vi } from "vitest";

import { action as getListedAction } from "./provider.get-listed.$step";

/**
 * Route actions with the account and database faked: what the send step
 * refuses. Real RLS stays covered by integration/providers.test.ts.
 */
const mocks = vi.hoisted(() => ({
  requireSignedIn: vi.fn(),
}));
vi.mock("../auth/session.server", () => ({
  requireSignedIn: mocks.requireSignedIn,
}));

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

beforeEach(() => {
  vi.unstubAllGlobals();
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
