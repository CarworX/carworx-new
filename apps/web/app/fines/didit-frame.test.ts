import { describe, expect, it } from "vitest";

import { DIDIT_ORIGIN, frameEvent, frameUrl } from "./didit-frame";

describe("Didit frame", () => {
  it("asks Didit for the framed layout", () => {
    expect(frameUrl(`${DIDIT_ORIGIN}/session/abc`)).toBe(
      `${DIDIT_ORIGIN}/session/abc?sdk_presentation=embedded`,
    );
  });

  it("reads the messages it needs", () => {
    const read = (data: unknown) => frameEvent(DIDIT_ORIGIN, data);
    expect(read({ type: "didit:completed" })).toEqual({ kind: "done" });
    expect(read({ type: "didit:cancelled" })).toEqual({ kind: "left" });
    expect(read({ type: "didit:close_request" })).toEqual({ kind: "left" });
    expect(
      read({ type: "didit:layout", data: { contentHeight: 612 } }),
    ).toEqual({ kind: "height", height: 612 });
  });

  it("ignores other origins and malformed messages", () => {
    expect(
      frameEvent("https://verify.didit.me.evil.example", {
        type: "didit:completed",
      }),
    ).toBeNull();
    for (const data of [
      null,
      "didit:completed",
      {},
      { type: "didit:layout" },
      { type: "didit:layout", data: { contentHeight: "1" } },
      { type: "didit:layout", data: { contentHeight: -1 } },
      { type: "didit:layout", data: { contentHeight: Infinity } },
    ])
      expect(frameEvent(DIDIT_ORIGIN, data)).toBeNull();
  });
});
