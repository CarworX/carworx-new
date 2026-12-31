import { ButtonLink, QuietLink } from "../Button";
import { NavBar, type AccountInfo } from "../NavBar";
import { useBookingsOpen, useFinesOpen, useSiteViewer } from "./useSiteViewer";

/**
 * The site header on every public page and the auth pages (redesign A1,
 * B-02/B-03/B-04). It knows the signed-in person from the root loader, so the
 * same header is right everywhere. Links are hash links into the landing page,
 * so from any page they go home and to the section.
 */
export const SITE_NAV = [
  { href: "/#services", label: "Find a service" },
  { href: "/#fines", label: "Fines" },
  { href: "/#business", label: "For businesses" },
] as const;

export const GET_LISTED = "/list-your-business/details";

function SignedOutActions() {
  return (
    <>
      <QuietLink href="/sign-in">Sign in</QuietLink>
      <ButtonLink href="/sign-up" size="sm" arrow>
        Sign up
      </ButtonLink>
    </>
  );
}

function SignedOutSheet() {
  return (
    <>
      <div className="cx-sheet-acct">
        <ButtonLink href="/sign-in" variant="secondary" block>
          Sign in
        </ButtonLink>
        <ButtonLink href="/sign-up" block>
          Sign up
        </ButtonLink>
      </div>
      <ButtonLink href={GET_LISTED} variant="secondary" block arrow>
        List your business
      </ButtonLink>
    </>
  );
}

export function SiteHeader() {
  const { viewer, csrf } = useSiteViewer();
  const finesOpen = useFinesOpen();
  const bookingsOpen = useBookingsOpen();
  const nav = SITE_NAV.filter((l) => finesOpen || l.href !== "/#fines");
  if (viewer === null) {
    return (
      <NavBar
        items={nav}
        action={<SignedOutActions />}
        sheetActions={<SignedOutSheet />}
      />
    );
  }
  // Name only: never the full email (C1 rule). The menu shows the first name,
  // or "Account" when no name is on file yet.
  const account: AccountInfo = {
    name: viewer.firstName ?? "Account",
    sub: "Your CarworX account",
    initials: viewer.initials,
    csrf,
    links: [
      { href: "/account/enquiries", label: "My enquiries" },
      ...(bookingsOpen
        ? [{ href: "/account/bookings", label: "My bookings" }]
        : []),
      { href: "/account/saved", label: "Saved businesses" },
      ...(finesOpen ? [{ href: "/fines/mine", label: "My fines" }] : []),
      { href: "/account", label: "Account" },
      { href: "/my-business", label: "My business" },
    ],
  };
  // The account section (links and sign-out) comes from NavBar itself, in the
  // menu and in the sheet, so nothing is listed twice.
  return <NavBar items={nav} account={account} />;
}
