/**
 * The parts of the framed ID check that the browser and the server share.
 * Pure. Nothing here decides a result: only the signed webhook does.
 */
export const DIDIT_ORIGIN = "https://verify.didit.me";

/** The page's policy: the site default, plus Didit as the only frame. */
export const DIDIT_FRAME_CSP = `frame-ancestors 'none'; base-uri 'self'; object-src 'none'; frame-src ${DIDIT_ORIGIN}`;

/** The session address with the layout Didit draws for a frame. */
export function frameUrl(sessionUrl: string): string {
  const url = new URL(sessionUrl);
  url.searchParams.set("sdk_presentation", "embedded");
  return url.href;
}

export type FrameEvent =
  { kind: "done" } | { kind: "left" } | { kind: "height"; height: number };

/**
 * What a message from the frame means, or null to ignore it. The caller checks
 * the sender window; this checks the origin and the shape.
 */
export function frameEvent(origin: string, data: unknown): FrameEvent | null {
  if (origin !== DIDIT_ORIGIN || data === null || typeof data !== "object")
    return null;
  const message = data as { type?: unknown; data?: unknown };
  switch (message.type) {
    case "didit:completed":
      return { kind: "done" };
    case "didit:cancelled":
    case "didit:close_request":
      return { kind: "left" };
    case "didit:layout": {
      const height = (message.data as { contentHeight?: unknown } | undefined)
        ?.contentHeight;
      return typeof height === "number" && height > 0 && height < 10_000
        ? { kind: "height", height }
        : null;
    }
    default:
      return null;
  }
}
