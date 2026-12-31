import { describe, expect, it } from "vitest";

import { parseReading, readDiditSession } from "./reading.server";
import { declineReason } from "./risks";

const SESSION = "d9100000-0000-4000-8000-000000000001";
const env = { CARWORX_ENV: "staging", DIDIT_API_KEY: "synthetic" };
// The shape of a real sandbox answer, with made-up values.
const decision = {
  session_id: SESSION,
  id_verifications: [
    {
      status: "In Review",
      document_type: "Identity Card",
      full_name: "Pat\u202e Synthetic",
      personal_number: "9001010009081",
      document_number: "SECRETDOC1",
      date_of_birth: "1990-01-01",
      portrait_image: "https://photos.example.test/portrait.jpg",
      warnings: [
        {
          risk: "NAME_NOT_DETECTED",
          log_type: "warning",
          short_description: "First name and/or last name not detected",
        },
        {
          risk: "QR_NOT_DETECTED",
          log_type: "information",
          short_description: "QR not detected",
        },
      ],
    },
  ],
  liveness_checks: [{ status: "Approved", score: 99, warnings: [] }],
  face_matches: [
    {
      status: "In Review",
      score: 71.4,
      warnings: [
        {
          risk: "LOW_FACE_MATCH_SIMILARITY",
          log_type: "warning",
          short_description: "Low face match similarity",
        },
      ],
    },
  ],
};

describe("what an admin sees of a Didit check", () => {
  it("keeps verdicts, scores and warnings", () => {
    const reading = parseReading(decision);
    expect(reading.checks.map((c) => `${c.label}: ${c.text}`)).toEqual([
      "Document authentic: Check",
      "Liveness (real person): Passed",
      "Face match to ID photo: 71%",
      "Document readable: Check",
    ]);
    expect(reading.warnings).toEqual([
      "The name couldn't be read",
      "The selfie may not match the ID photo",
    ]);
    expect(reading.document).toBe("ID card or book");
    expect(reading.nameOnDocument).toBe("Pat Synthetic");
    expect(reading.birthDate).toBe("matches");
  });

  it("never passes on a photo, a full number or a birth date", () => {
    const text = JSON.stringify(parseReading(decision));
    for (const secret of [
      "photos.example.test",
      "9001010009081",
      "SECRETDOC1",
      "1990-01-01",
    ])
      expect(text).not.toContain(secret);
  });

  it("drops free text that could carry a number, a date or a link", () => {
    const reading = parseReading({
      session_id: SESSION,
      id_verifications: [
        {
          status: "Declined",
          document_type: "9001010009081",
          full_name: "Pat 9001010009081",
          warnings: [
            {
              risk: "SOMETHING_NEW",
              log_type: "error",
              short_description:
                "9001010009081 born 1990-01-01 https://photos.example.test/a.jpg",
            },
          ],
        },
      ],
    });
    expect(JSON.stringify(reading)).not.toMatch(/9001|1990|photos/);
    expect(reading.warnings).toEqual([
      "Another warning: open Didit's console to read it",
    ]);
    expect(reading.nameOnDocument).toBeNull();
    expect(
      parseReading({ id_verifications: [{ full_name: "Zoë O'Neill-Dlamini" }] })
        .nameOnDocument,
    ).toBe("Zoë O'Neill-Dlamini");
  });

  it("copes with a simulated check that has no results", () => {
    expect(
      parseReading({
        session_id: SESSION,
        id_verifications: null,
        liveness_checks: null,
        face_matches: null,
      }),
    ).toEqual({
      checks: [],
      warnings: [],
      document: null,
      nameOnDocument: null,
      birthDate: null,
    });
  });

  it("asks only on staging, and only believes an answer about that session", async () => {
    const urls: string[] = [];
    const send = ((url: string) => {
      urls.push(url);
      return Promise.resolve(Response.json(decision));
    }) as unknown as typeof fetch;
    expect(
      await readDiditSession(
        { ...env, CARWORX_ENV: "production" },
        SESSION,
        send,
      ),
    ).toBeNull();
    expect(await readDiditSession(env, "../users", send)).toBeNull();
    expect(urls).toEqual([]);
    expect(await readDiditSession(env, SESSION, send)).not.toBeNull();
    expect(
      await readDiditSession(env, SESSION.replace("d91", "d92"), send),
    ).toBeNull();
  });

  it("is null when Didit is down, so the page still opens", async () => {
    const down = (() =>
      Promise.resolve(new Response("", { status: 500 }))) as typeof fetch;
    const cut = (() => Promise.reject(new Error("cut"))) as typeof fetch;
    expect(await readDiditSession(env, SESSION, down)).toBeNull();
    expect(await readDiditSession(env, SESSION, cut)).toBeNull();
  });
});

describe("why Didit declined", () => {
  it.each([
    ["DOCUMENT_EXPIRED", "document_expired"],
    ["LOW_FACE_MATCH_SIMILARITY", "face_mismatch"],
    ["LIVENESS_FACE_ATTACK", "liveness_failed"],
    ["COULD_NOT_RECOGNIZE_DOCUMENT", "document_unreadable"],
    ["ID_DOCUMENT_IN_BLOCKLIST", "verification_declined"],
  ])("%s becomes %s", (risk, reason) => {
    expect(declineReason([{ risk, log_type: "error" }])).toBe(reason);
  });

  it("lets an error decide before a warning, and ignores information", () => {
    expect(
      declineReason([
        { risk: "NAME_NOT_DETECTED", log_type: "warning" },
        { risk: "DOCUMENT_EXPIRED", log_type: "error" },
      ]),
    ).toBe("document_expired");
    expect(
      declineReason([{ risk: "LOW_FACE_QUALITY", log_type: "information" }]),
    ).toBe("verification_declined");
    expect(declineReason([])).toBe("verification_declined");
  });
});
