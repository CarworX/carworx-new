import { describe, expect, it, vi } from "vitest";

import {
  makeDiditEraser,
  makeDiditUserEraser,
  purgeDiditSessions,
  purgeDiditUsers,
} from "./didit-erasure.server";

const id = "00000000-0000-4000-8000-000000000001";
const providerSession = "00000000-0000-4000-8000-000000000002";
const claim_id = "00000000-0000-4000-8000-000000000003";
const env = { DIDIT_API_KEY: "synthetic" };

describe("Didit privacy erasure", () => {
  it("requests erasure without biometric retention and checks the response", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        session_id: providerSession,
        face_retention_outcome: "deleted",
      }),
    );
    await expect(
      makeDiditEraser(env, send)?.(providerSession, id),
    ).resolves.toBe("erased");
    expect(send).toHaveBeenCalledWith(
      "https://verification.didit.me/v3/session/" +
        providerSession +
        "/delete/",
      expect.objectContaining({
        method: "DELETE",
        redirect: "manual",
        body: JSON.stringify({
          deletion_instruction: "privacy_erasure",
          retain_face_embeddings: false,
          instruction_id: id,
        }),
      }),
    );
  });

  it.each([404, 503])(
    "keeps an unconfirmed job pending when Didit returns %s",
    async (status) => {
      const send = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status }));
      await expect(
        makeDiditEraser(env, send)?.(providerSession, id),
      ).resolves.toBeNull();
    },
  );

  it("acknowledges only completed erasures and passes the lease and instruction ID", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          { id, provider_session_id: providerSession, claim_id },
          { id: claim_id, provider_session_id: providerSession, claim_id },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ done: true }] });
    const client = {
      connect: vi.fn(),
      query,
      end: vi.fn().mockResolvedValue(undefined),
    };
    const erase = vi
      .fn()
      .mockResolvedValueOnce("erased")
      .mockResolvedValueOnce(null);
    const result = await purgeDiditSessions(
      { connectionString: "local" },
      () => Promise.resolve(client),
      erase,
    );
    expect(result).toEqual({ erased: 1, retry: 1, configured: true });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining("complete_didit_deletion"),
      [id, claim_id],
    );
    expect(erase).toHaveBeenNthCalledWith(1, providerSession, id);
  });
});

describe("erasing the person at Didit (plan step A5)", () => {
  const answers = (...list: Response[]) => {
    const send = vi.fn<typeof fetch>();
    for (const answer of list) send.mockResolvedValueOnce(answer);
    return send;
  };

  it("deletes exactly one person, by the id we gave Didit", async () => {
    const send = answers(Response.json({ deleted: 1 }));
    await expect(makeDiditUserEraser(env, send)?.(id)).resolves.toBe("erased");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      "https://verification.didit.me/v3/users/delete/",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ vendor_data_list: [id] }),
      }),
    );
  });

  it("never asks with anything but one of our ids", async () => {
    const send = answers();
    for (const bad of ["", "*", "all", `${id},${claim_id}`])
      await expect(makeDiditUserEraser(env, send)?.(bad)).resolves.toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("believes nobody was there only when Didit doesn't know them", async () => {
    const none = () => Response.json({ deleted: 0 });
    await expect(
      makeDiditUserEraser(
        env,
        answers(none(), new Response("", { status: 404 })),
      )?.(id),
    ).resolves.toBe("not_there");
    // A legal hold: Didit answers 200, deletes nobody and still has them.
    await expect(
      makeDiditUserEraser(env, answers(none(), Response.json({})))?.(id),
    ).resolves.toBeNull();
  });

  it.each([401, 409, 503])("tries again later after %s", async (status) => {
    await expect(
      makeDiditUserEraser(env, answers(new Response("", { status })))?.(id),
    ).resolves.toBeNull();
  });

  it("finishes confirmed people and leaves the rest queued", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          { id, provider_user_id: providerSession, claim_id },
          { id: claim_id, provider_user_id: id, claim_id },
          { id: providerSession, provider_user_id: claim_id, claim_id },
        ],
      })
      .mockResolvedValue({ rows: [{ done: true }] });
    const erase = vi
      .fn()
      .mockResolvedValueOnce("erased")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("not_there");
    const result = await purgeDiditUsers(
      { connectionString: "local" },
      () =>
        Promise.resolve({
          connect: vi.fn(),
          query,
          end: vi.fn().mockResolvedValue(undefined),
        }),
      erase,
    );
    expect(result).toEqual({ erased: 2, retry: 1, configured: true });
    expect(query.mock.calls.slice(1).map((call) => call[1] as unknown)).toEqual(
      [
        [id, claim_id, true],
        [providerSession, claim_id, false],
      ],
    );
  });
});
