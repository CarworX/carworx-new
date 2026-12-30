import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatusNote } from "./Note";

describe("StatusNote", () => {
  it("announces errors, and a warning only when asked", () => {
    const load = renderToStaticMarkup(
      <StatusNote tone="warn" alert title="We couldn't load it." />,
    );
    expect(load).toContain('role="alert"');
    expect(load).toContain("cx-note warn");
    expect(
      renderToStaticMarkup(<StatusNote tone="warn" title="Heads up." />),
    ).not.toContain("role=");
    expect(
      renderToStaticMarkup(<StatusNote tone="err" title="That failed." />),
    ).toContain('role="alert"');
  });
});
