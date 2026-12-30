// @vitest-environment happy-dom
// Only Didit's own frame can end the check on screen, and it decides nothing.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiditFrame } from "./DiditFrame";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SESSION = "https://verify.didit.me/session/abc";
let host: HTMLDivElement;
let root: Root;
const onDone = vi.fn();
const onLeave = vi.fn();
const frame = () => host.querySelector("iframe") as HTMLIFrameElement;
const send = (
  type: string,
  over: { origin?: string; source?: unknown } = {},
) => {
  const event = new Event("message");
  Object.assign(event, {
    origin: "https://verify.didit.me",
    source: frame().contentWindow,
    data: { type },
    ...over,
  });
  act(() => {
    window.dispatchEvent(event);
  });
};

beforeEach(() => {
  onDone.mockReset();
  onLeave.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root.render(
      <DiditFrame sessionUrl={SESSION} onDone={onDone} onLeave={onLeave} />,
    );
  });
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

describe("DiditFrame", () => {
  it("loads the session and lends it the camera only", () => {
    expect(frame().getAttribute("src")).toBe(
      `${SESSION}?sdk_presentation=embedded`,
    );
    expect(frame().getAttribute("allow")).toBe(
      "camera; fullscreen; autoplay; clipboard-write",
    );
  });

  it("tells the page when Didit finishes or closes", () => {
    send("didit:completed");
    expect(onDone).toHaveBeenCalledTimes(1);
    send("didit:cancelled");
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("ignores other origins and other windows", () => {
    send("didit:completed", { origin: "https://evil.example" });
    send("didit:completed", { source: window });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("can always be closed", () => {
    act(() => {
      host.querySelector("button")?.click();
    });
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});
