import { describe, expect, it } from "vitest";

import { enquirySteps } from "./Steps";

const states = (over: Partial<Parameters<typeof enquirySteps>[0]>) =>
  enquirySteps({
    business: "Synthetic Wash",
    sent: "today",
    answered: "today",
    state: "customer",
    closedBy: null,
    ...over,
  }).map((s) => s.state);

describe("customer enquiry steps", () => {
  it("waits for the business, then for the customer", () => {
    expect(states({ answered: null, state: "business" })).toEqual([
      "done",
      "now",
      "next",
      "next",
    ]);
    expect(states({})).toEqual(["done", "done", "now", "next"]);
  });
  it("counts it as decided only when the customer closed it", () => {
    const closed = { state: "closed" };
    expect(states({ ...closed, closedBy: "customer" })[2]).toBe("done");
    expect(states({ ...closed, closedBy: "business" })[2]).toBe("next");
    expect(states({ ...closed, closedBy: null })[2]).toBe("next");
  });
});
