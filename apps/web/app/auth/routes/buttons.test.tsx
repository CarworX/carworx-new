import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import Account from "./account";
import CheckEmail from "./check-email";
import Confirm from "./confirm";
import ForgotPassword from "./forgot-password";
import Mfa from "./mfa";
import ResetPassword from "./reset-password";

const PAGES: [string, unknown, unknown][] = [
  [
    "account",
    Account,
    { csrf: "t", email: "a@example.test", organisations: [], notice: null },
  ],
  ["check-email", CheckEmail, { csrf: "t", justSignedUp: false }],
  ["confirm", Confirm, { csrf: "t", link: { hash: "h", type: "email" } }],
  ["forgot-password", ForgotPassword, { csrf: "t" }],
  ["mfa set-up", Mfa, { csrf: "t", returnTo: "", challengeFactorId: null }],
  ["mfa code", Mfa, { csrf: "t", returnTo: "", challengeFactorId: "f" }],
  ["reset-password", ResetPassword, { csrf: "t", hasSession: true }],
];

describe("account pages use the shared button", () => {
  it.each(PAGES)("%s", (_name, component, loaderData) => {
    const Page = component as ComponentType<{ loaderData: unknown }>;
    const Stub = createRoutesStub([
      { path: "/", Component: () => <Page loaderData={loaderData} /> },
    ]);
    const html = renderToStaticMarkup(<Stub />);
    // Every submit button on the page, the header's own controls aside.
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    const buttons = main.match(/<button[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).toContain("cx-btn");
      expect(button).toContain('type="submit"');
    }
  });
});
