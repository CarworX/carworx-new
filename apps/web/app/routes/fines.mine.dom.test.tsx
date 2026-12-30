// @vitest-environment happy-dom
// The pay button names the total of the ticked fines only, as the server charges.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import MyFines from "./fines.mine";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const fine = (id: string, cents: number) => ({
  id,
  issuer: "Highveld Metro Traffic",
  offence: "Speeding notice",
  issued: "2026-11-15",
  amountCents: cents,
  payCents: cents,
  discounted: false,
  payable: true,
  reasonNotPayable: null,
});

const loaderData = {
  csrf: "t",
  checkedAt: "2026-11-25T06:15:00Z",
  payment: null,
  view: {
    kind: "list",
    payable: [fine("GP-1", 45000), fine("GP-2", 25000)],
    notPayable: [],
    totalCents: 70000,
    checkedAt: "2026-11-25T06:15:00Z",
    onlyNotPayable: false,
  },
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  const Page = MyFines as unknown as (p: {
    loaderData: unknown;
    actionData: unknown;
  }) => React.JSX.Element;
  const Stub = createRoutesStub([
    {
      path: "/fines/mine",
      Component: () => <Page loaderData={loaderData} actionData={undefined} />,
    },
  ]);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root.render(<Stub initialEntries={["/fines/mine"]} />);
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

const tick = (id: string) => {
  const box = host.querySelector<HTMLInputElement>(`input[value="${id}"]`);
  if (!box) throw new Error(`missing ${id}`);
  act(() => {
    box.click();
  });
};
const button = () =>
  host.querySelector('button[type="submit"]')?.textContent ?? "";

describe("/fines/mine pay button", () => {
  it("follows the ticked fines, and names no amount when none are", () => {
    const none = "Pay selected fines on a secure checkout";
    expect(button()).toBe(none);
    tick("GP-1");
    expect(button()).toBe("Pay R 450,00 on a secure checkout");
    tick("GP-2");
    expect(button()).toBe("Pay R 700,00 on a secure checkout");
    tick("GP-1");
    expect(button()).toBe("Pay R 250,00 on a secure checkout");
    tick("GP-2");
    expect(button()).toBe(none);
  });
});
