import { describe, expect, it } from "vitest";

import { caseText, heldText, refundLabel } from "./operations";

describe("admin money wording", () => {
  it("shows an unknown state as it is instead of failing", () => {
    expect(refundLabel("held").label).toBe("Waiting for you");
    expect(refundLabel("constructor").label).toBe("constructor");
    expect(caseText("toString").title).toBe("toString");
  });
  it("lets an admin send a held refund only once there is something to decide on", () => {
    expect(heldText("dispute").canSend).toBe(false);
    expect(heldText("message").canSend).toBe(false);
    expect(heldText("decision").canSend).toBe(true);
    expect(heldText("unread")).toMatchObject({ canSend: true });
    expect(heldText("unread").text).toContain("couldn't read it");
  });
});
