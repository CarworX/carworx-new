import { describe, expect, it } from "vitest";

import { caseText, refundLabel } from "./operations";

describe("admin money wording", () => {
  it("shows an unknown state as it is instead of failing", () => {
    expect(refundLabel("held").label).toBe("Waiting for you");
    expect(refundLabel("constructor").label).toBe("constructor");
    expect(caseText("toString").title).toBe("toString");
  });
});
