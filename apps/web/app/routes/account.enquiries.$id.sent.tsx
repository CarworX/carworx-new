/** /account/enquiries/:id/sent: "on its way" (approved screen 2, D-103). */
import { useEffect } from "react";
import { data } from "react-router";

import { throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { myEnquiries } from "../enquiries/mine.server";
import { Steps } from "../enquiries/Steps";
import { useEnquiryDraft } from "../enquiries/useEnquiryDraft";
import { whenText } from "../enquiries/view";
import { UUID } from "../server/providers/forms";
import { ButtonLink } from "../ui/Button";
import { Crumbs } from "../ui/Crumbs";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.enquiries.$id.sent";

export const meta: Route.MetaFunction = () => [
  { title: "Enquiry sent · CarworX" },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  if (!UUID.test(params.id)) throwStatus(404, signedIn.headers);
  const found = await myEnquiries(signedIn.supabase, { id: params.id });
  if (found === null) throwStatus(503, signedIn.headers);
  const enquiry = found[0];
  if (enquiry === undefined) throwStatus(404, signedIn.headers);
  return data(
    {
      id: enquiry.id,
      listing: enquiry.listing_public_id,
      business: enquiry.listing_name,
      sent: [whenText(enquiry.created_at, Date.now()), enquiry.service_name]
        .filter((part) => part !== null)
        .join(" · "),
    },
    { headers: signedIn.headers },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export default function EnquirySent({ loaderData: e }: Route.ComponentProps) {
  const { clear } = useEnquiryDraft(e.listing);
  useEffect(() => {
    clear();
  }, [clear]);
  return (
    <PublicShell>
      <section className="cx-ask cx-flow" aria-labelledby="sent-h">
        <Crumbs items={[{ label: "Enquiry sent" }]} />
        <h1 id="sent-h" className="cx-h1">
          Your enquiry is on its way
        </h1>
        <p className="cx-sub">
          You haven&rsquo;t paid anything. {e.business}&rsquo;s reply will show
          in My enquiries.
        </p>
        <div className="cx-card cx-ask-form">
          <Steps
            steps={[
              { title: "Enquiry sent", note: e.sent, state: "done" },
              {
                title: `${e.business} replies`,
                note: "With a price range or a question",
                state: "now",
              },
              {
                title: "You decide",
                note: "Visit them, ask more, or close it",
                state: "next",
              },
              {
                title: "Leave a review",
                note: "Tell other drivers how it went",
                state: "next",
              },
            ]}
          />
          <div className="cx-actions">
            <ButtonLink href={`/account/enquiries/${e.id}`} variant="primary">
              View my enquiry
            </ButtonLink>
            <ButtonLink href="/search" variant="outline">
              Keep browsing
            </ButtonLink>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
