import { describe, expect, it } from "vitest";

import { placeHref, readPlace } from "./place";

const read = (query: string) => readPlace(new URLSearchParams(query));

describe("the place in a page address", () => {
  it("reads a South African point and its name", () => {
    expect(read("lat=-26.15&lng=28.04&near=Rosebank")).toEqual({
      lat: "-26.15",
      lng: "28.04",
      near: "Rosebank",
    });
  });

  it("ignores anything else", () => {
    for (const query of [
      "",
      "lat=-26.15",
      "lat=&lng=",
      "lat=51.5&lng=0.1",
      "lat=1e1&lng=28",
      "lat=-26.15&lng=NaN",
    ])
      expect(read(query)).toBeNull();
    expect(read("lat=-26&lng=28&near=%3Cb%3E")?.near).toBe("");
  });

  it("builds links without empty values", () => {
    const place = { lat: "-26.15", lng: "28.04", near: "" };
    expect(placeHref("/", place, { open: null, radius: "50" })).toBe(
      "/?lat=-26.15&lng=28.04&radius=50",
    );
    expect(placeHref("/services/x", null)).toBe("/services/x");
  });
});
