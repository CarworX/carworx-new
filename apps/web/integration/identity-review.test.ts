import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  attr,
  Browser,
  createConfirmedUser,
  makePlatformAdmin,
  signIn,
  sql,
  sqlRows,
  stack,
  totp,
  workerEnv,
} from "./harness";

// Plan steps A1 and A4: a person's ID check from review to decline, lock-out
// and unlock, through the built Worker. Didit is a stand-in. SYNTHETIC DATA.

const env = {
  ...workerEnv,
  CARWORX_ENV: "staging",
  FINES_PROVIDER: "sandbox",
  SEARCH_CURSOR_KEY: `synthetic-identity-${randomUUID()}`,
  DIDIT_API_KEY: "synthetic-didit-key",
  FORMS_DB: { connectionString: stack.dbUrl },
};
const LIST = "/admin/id-checks";
const VERIFY = "/fines/confirm-id";

async function browserFor(email: string) {
  const signedIn = await signIn(email);
  const browser = new Browser(env);
  for (const [name, value] of signedIn.jar) browser.jar.set(name, value);
  return browser;
}

async function stepUp(browser: Browser): Promise<void> {
  const enrolled = await browser.send("/sign-in/security-code", {
    form: { intent: "enrol", returnTo: "/admin" },
  });
  const secret = attr(enrolled.body, "data-totp-secret") ?? "";
  const factorId =
    /name="factorId" value="([^"]+)"/.exec(enrolled.body)?.[1] ?? "";
  const verified = await browser.send("/sign-in/security-code", {
    form: {
      intent: "verify",
      factorId,
      code: totp(secret),
      returnTo: "/admin",
    },
  });
  if (verified.status !== 302) throw new Error("TOTP step-up failed");
}

/** The page as it reads: React puts comments between pieces of text. */
const read = async (browser: Browser, path: string) =>
  (await browser.send(path)).body.replaceAll("<!-- -->", "");

/** Checks one to `count`; the last one is in review. */
function checks(user: string, count: number) {
  const ids = Array.from({ length: count }, () => randomUUID());
  sql(
    ids
      .map(
        (id, i) =>
          `insert into private.identity_checks(id,user_id,provider_session_id,status,attempt,id_last4,created_at,decline_reason,decided_by,decided_at) values ` +
          (i === count - 1
            ? `('${id}','${user}','${id}','in_review',${String(i + 1)},'9081',now()-interval '6 hours',null,null,null)`
            : `('${id}','${user}','${id}','declined',${String(i + 1)},null,now()-interval '${String(9 - i)} hours','face_mismatch','didit',now())`),
      )
      .join(";"),
  );
  return ids.at(-1) ?? "";
}

const real = globalThis.fetch;
const asked: string[] = [];
let admin: Browser;
beforeAll(async () => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    const session =
      /^https:\/\/verification\.didit\.me\/v3\/session\/([^/]+)\/decision\/$/.exec(
        url,
      )?.[1];
    if (session === undefined) return real(input, init);
    asked.push(session);
    return Promise.resolve(
      Response.json({
        session_id: session,
        id_verifications: [
          {
            status: "Approved",
            document_type: "Identity Card",
            full_name: "Pat Example Synthetic",
            personal_number: "9001010009081",
            date_of_birth: "1990-01-01",
            portrait_image: "https://photos.example.test/portrait.jpg",
            warnings: [],
          },
        ],
        liveness_checks: [{ status: "Approved", score: 99, warnings: [] }],
        face_matches: [
          {
            status: "In Review",
            score: 71,
            warnings: [
              {
                risk: "LOW_FACE_MATCH_SIMILARITY",
                log_type: "warning",
                short_description: "Low face match similarity",
              },
            ],
          },
        ],
      }),
    );
  });
  const person = await createConfirmedUser("id-review-admin");
  makePlatformAdmin(person.id);
  admin = await browserFor(person.email);
  await stepUp(admin);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe("an ID check that needs a second look", () => {
  it("goes from review to declined, locked and unlocked", async () => {
    const user = await createConfirmedUser("id-review");
    const id = checks(user.id, 3);
    const person = await browserFor(user.email);
    const waiting = await read(person, VERIFY);
    expect(waiting).toContain("A person is checking it.");
    expect(waiting).toContain("email you either way");

    // The admin sees who, why and which document, but no photo or full number.
    const list = await read(admin, LIST);
    expect(list).toContain(user.email);
    expect(list).toContain("The selfie may not match the ID photo");
    expect(asked).toContain(id);
    const page = await read(admin, `${LIST}/${id}`);
    expect(page).toContain("71%");
    expect(page).toContain("Pat Example Synthetic");
    expect(page).toContain("Matches the ID number");
    for (const secret of ["9001010009081", "1990-01-01", "photos.example.test"])
      expect(page).not.toContain(secret);

    const declined = await admin.send(`${LIST}/${id}`, {
      form: {
        intent: "decline",
        reason: "Face doesn't match the ID photo",
        note: "Take the selfie without a hat.",
      },
    });
    expect(declined.status).toBe(302);
    const locked = await read(person, VERIFY);
    expect(locked).toContain("after 3 tries.");
    expect(locked).toContain(
      "Face doesn&#x27;t match the ID photo. Take the selfie without a hat.",
    );
    const reference = /VR-\d{4}-[0-9A-F]{8}/.exec(locked)?.[0] ?? "none";
    const after = await read(admin, `${LIST}/${id}`);
    expect(after).toContain("Locked out");
    expect(after).toContain(reference);

    expect(
      (await admin.send(`${LIST}/${id}`, { form: { intent: "unlock" } }))
        .status,
    ).toBe(400);
    const unlocked = await admin.send(`${LIST}/${id}`, {
      form: { intent: "unlock", why: "Checked with them by phone" },
    });
    expect(unlocked.status).toBe(302);
    expect(await read(admin, `${LIST}/${id}`)).not.toContain("Locked out");
    expect(await read(person, VERIFY)).toContain("Start verification");
    expect(
      sqlRows(
        `select event from private.fines_mail where subject_id = '${id}'`,
      ),
    ).toEqual(["id_declined"]);
  });

  it("shows the last four digits once approved", async () => {
    const user = await createConfirmedUser("id-review-ok");
    const id = checks(user.id, 1);
    expect(
      (await admin.send(`${LIST}/${id}`, { form: { intent: "approve" } }))
        .status,
    ).toBe(302);
    const person = await browserFor(user.email);
    expect(await read(person, VERIFY)).toContain(
      "Your ID ending 9081 is confirmed.",
    );
    expect(await read(person, "/fines/mine")).toContain(
      "ID verified · ending 9081",
    );
    const approved = await read(admin, `${LIST}?status=approved`);
    expect(approved).toContain(user.email);
  });

  it("is not there for anyone else", async () => {
    const user = await createConfirmedUser("id-review-other");
    const id = checks(user.id, 1);
    const person = await browserFor(user.email);
    expect((await person.send(LIST)).status).toBe(404);
    expect((await person.send(`${LIST}/${id}`)).status).toBe(404);
    expect(
      (await person.send(`${LIST}/${id}`, { form: { intent: "approve" } }))
        .status,
    ).toBe(404);
  });
});
