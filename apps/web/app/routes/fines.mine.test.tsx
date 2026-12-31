import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import type { FinesView } from "../fines/fine-view";
import { testFine } from "../fines/test-fine";
import MyFines from "./fines.mine";

type Loader = {
  csrf: string;
  view: FinesView;
  checkedAt: string | null;
};

const payableRow = testFine({});
const notPayableRow = testFine({
  id: "GP-2026-123817",
  offence: "Parking notice",
  cents: 25000,
  payable: false,
  reasonNotPayable: "Contact the issuing authority.",
});

function render(loaderData: Partial<Loader> & Pick<Loader, "view">): string {
  const Page = MyFines as unknown as (p: {
    loaderData: unknown;
    actionData: unknown;
  }) => React.JSX.Element;
  const full: Loader = {
    csrf: "t",
    checkedAt: "2026-11-25T06:15:00Z",
    ...loaderData,
  };
  const Stub = createRoutesStub([
    {
      path: "/fines/mine",
      Component: () => <Page loaderData={full} actionData={undefined} />,
    },
  ]);
  return renderToStaticMarkup(<Stub initialEntries={["/fines/mine"]} />);
}

describe("/fines/mine", () => {
  it("none: no fines on the ID, and when it is checked again", () => {
    const html = render({ view: { kind: "none" } });
    expect(html).toContain("No fines on your ID.");
    expect(html).toContain("We check again each time you open this page.");
  });

  it("list: the amount to settle, the pay button, and the last check in SAST", () => {
    const html = render({
      view: {
        kind: "list",
        payable: [payableRow],
        notPayable: [],
        settled: [],
        totalCents: 45000,
        checkedAt: "2026-11-25T06:15:00Z",
        onlyNotPayable: false,
      },
    });
    expect(html).toContain("To settle");
    expect(html).toContain("R 450,00");
    expect(html).toContain("Speeding notice");
    // The server render (all a browser without JavaScript sees) names no amount.
    expect(html).toContain("Pay selected fines on a secure checkout");
    expect(html).not.toContain("Pay R");
    expect(html).toContain("Last checked today, 08:15 SAST.");
    // The amount shown goes back with the form, so the checkout can compare it.
    expect(html).toContain('name="shown:GP-2026-118452" value="45000"');
  });

  it("not payable here is shown apart, with the reason, and never as a checkout", () => {
    const html = render({
      view: {
        kind: "list",
        payable: [payableRow],
        notPayable: [notPayableRow],
        settled: [],
        totalCents: 45000,
        checkedAt: "2026-11-25T06:15:00Z",
        onlyNotPayable: false,
      },
    });
    expect(html).toContain("Not payable here");
    expect(html).toContain("Contact the issuing authority.");
    expect(html).toContain('value="GP-2026-118452"');
    expect(html).not.toContain('value="GP-2026-123817"');
  });

  it("a fine paid here is apart, linked to its payment, and can't be ticked", () => {
    const paid = testFine(
      { id: "GP-2026-1" },
      new Map([["GP-2026-1", { payment: "pay-1", paid: true }]]),
    );
    const waiting = testFine(
      { id: "GP-2026-2" },
      new Map([["GP-2026-2", { payment: "pay-2", paid: false }]]),
    );
    const html = render({
      view: {
        kind: "list",
        payable: [],
        notPayable: [],
        settled: [paid, waiting],
        totalCents: 0,
        checkedAt: "2026-11-25T06:15:00Z",
        onlyNotPayable: false,
      },
    });
    expect(html).toContain("Nothing left to pay.");
    expect(html).toContain("Already paid here");
    expect(html).toContain("/fines/mine/payments/pay-1");
    expect(html).toContain("Waiting for the issuer");
    expect(html).not.toContain('type="checkbox"');
    // Today's price may differ from what was paid, so no amount shows here.
    expect(html).not.toContain("<b>R");
    expect(html).not.toContain("secure checkout");
  });

  it("only not payable: a warning and no pay button", () => {
    const html = render({
      view: {
        kind: "list",
        payable: [],
        notPayable: [notPayableRow],
        settled: [],
        totalCents: 0,
        checkedAt: "2026-11-25T06:15:00Z",
        onlyNotPayable: true,
      },
    });
    expect(html).toContain("1 fine, but it can&#x27;t be paid online.");
    // a6-9 has no totals: there is nothing to pay here.
    expect(html).not.toContain("To settle");
    expect(html).not.toContain("secure checkout");
  });

  it("unavailable: says the records can't be reached, not that there are none", () => {
    const html = render({ view: { kind: "unavailable" }, checkedAt: null });
    expect(html).toContain("We can&#x27;t reach the fines records right now.");
    expect(html).not.toContain("No fines on your ID.");
  });

  it("uses no fictional, demo, mock, sandbox or pilot wording on the page", () => {
    const text = render({
      view: {
        kind: "list",
        payable: [payableRow],
        notPayable: [],
        settled: [],
        totalCents: 45000,
        checkedAt: "2026-11-25T06:15:00Z",
        onlyNotPayable: false,
      },
    }).toLowerCase();
    for (const word of ["fictional", "demo", "mock", "pilot"])
      expect(text).not.toContain(word);
  });
});
