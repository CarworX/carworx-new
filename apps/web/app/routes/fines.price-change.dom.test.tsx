// @vitest-environment happy-dom
// After "the amount changed", both pages load the new price, so a retry works.
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  createRoutesStub,
  data,
  useActionData,
  useLoaderData,
} from "react-router";
import { expect, it } from "vitest";

import { PRICE_CHANGED_TEXT } from "../fines/fine-view";
import * as detail from "./fines.$id";
import * as list from "./fines.mine";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const row = (payCents: number) => ({
  id: "GP-1",
  issuer: "Highveld Metro Traffic",
  offence: "Red light notice",
  issued: "2026-12-10",
  amountCents: 60000,
  payCents,
  discounted: payCents < 60000,
  payable: true,
  reasonNotPayable: null,
});
const pages = [
  {
    name: "/fines/mine",
    field: "shown:GP-1",
    page: list,
    load: (cents: number) => ({
      csrf: "t",
      checkedAt: "2026-12-31T08:00:00Z",
      payment: null,
      view: {
        kind: "list",
        payable: [row(cents)],
        notPayable: [],
        totalCents: cents,
        checkedAt: "2026-12-31T08:00:00Z",
        onlyNotPayable: false,
      },
    }),
  },
  {
    name: "/fines/:id",
    field: "shown",
    page: detail,
    load: (cents: number) => ({ csrf: "t", fine: row(cents) }),
  },
];

it.each(pages)(
  "$name shows the new price after a refused payment",
  async ({ field, page, load }) => {
    let price = 30000;
    const sent: unknown[] = [];
    const Page = page.default as unknown as React.ComponentType<{
      loaderData: unknown;
      actionData: unknown;
    }>;
    const Stub = createRoutesStub([
      {
        path: "/",
        shouldRevalidate: page.shouldRevalidate,
        loader: () => load(price),
        HydrateFallback: () => null,
        Component: () => (
          <Page
            loaderData={useLoaderData<unknown>()}
            actionData={useActionData<unknown>()}
          />
        ),
        action: async ({ request }) => {
          sent.push((await request.formData()).get(field));
          return data({ problem: PRICE_CHANGED_TEXT }, { status: 409 });
        },
      },
    ]);
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const settle = () => new Promise((done) => setTimeout(done, 50));
    const pay = () =>
      act(async () => {
        host
          .querySelector<HTMLButtonElement>('form button[type="submit"]')
          ?.click();
        await settle();
      });
    await act(async () => {
      root.render(<Stub />);
      await settle();
    });
    price = 60000; // the discount ends while the page is open
    await pay();
    expect(host.textContent).toContain(PRICE_CHANGED_TEXT);
    await pay();
    expect(sent).toEqual(["30000", "60000"]);
    act(() => {
      root.unmount();
    });
    host.remove();
  },
);
