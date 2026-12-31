import { expect, it, vi } from "vitest";

import { handleError } from "../../entry.server";

it("logs a page's error by kind only, never its message or stack", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const error = new TypeError("no row for person@example.test");
  handleError(error, {
    request: new Request("https://carworx.example.test/"),
  } as Parameters<typeof handleError>[1]);
  expect(log.mock.calls).toEqual([['{"event":"crash","name":"TypeError"}']]);
  log.mockRestore();
});
