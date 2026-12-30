import source from "../../../../planning/legal/terms-free-site.md?raw";
import { LegalDocument } from "../legal/markdown";
import { PublicShell } from "../ui/public/PublicShell";
import type { Announcement } from "../ui/site/AnnouncementBar";
import type { Route } from "./+types/terms";

export const meta: Route.MetaFunction = () => [
  { title: "Terms of use · CarworX" },
  {
    name: "description",
    content:
      "The terms for using the free CarworX directory: search, listings, accounts, provider applications and enquiries.",
  },
];

/** Static text, no personal data: it may be cached. */
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "public, max-age=300",
});

const DRAFT: Announcement = {
  text: "This is a draft, not yet approved. Items in square brackets are still to be confirmed. The final version will be published here before CarworX launches.",
};

/**
 * /terms (G-PROD E2). Rendered from planning/legal/terms-free-site.md so the page
 * and the reviewed draft can't drift apart. Reviewer notes are stripped. The
 * draft notice stays until the owner approves the text (D-045).
 */
export default function Page() {
  return (
    <PublicShell current="/terms" announcement={DRAFT}>
      <h1 className="cx-h1">Terms of use</h1>
      <div className="mt-6 grid max-w-[70ch] gap-6">
        <LegalDocument source={source} />
      </div>
    </PublicShell>
  );
}
