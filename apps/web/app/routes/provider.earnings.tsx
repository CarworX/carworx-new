/**
 * /my-business/earnings: what a business earned, for its owners and managers.
 * The database checks the role and two-step sign-in and adds up the payments.
 */
import { data } from "react-router";

import { throwStatus } from "../auth/http.server";
import { bookingPage } from "../server/bookings/business.server";
import { todayLocal } from "../server/bookings/shared";
import { chosenBusiness, earnings } from "../server/money/business.server";
import { moneyView, periodFrom } from "../server/money/view";
import { BusinessPicker, NoBusiness } from "../ui/money/BusinessPicker";
import { MoneyView } from "../ui/money/MoneyView";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.earnings";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Earnings · CarworX" },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const query = new URL(request.url).searchParams;
  const picked = await chosenBusiness(signedIn, query.get("org"));
  const period = periodFrom(query);
  const report =
    picked.org === null
      ? null
      : await earnings(
          signedIn.supabase,
          picked.org.id,
          period.from,
          period.to,
        );
  if (report !== null && (report.error !== null || report.data === null))
    throwStatus(503, signedIn.headers);
  return data(
    {
      ...picked,
      ...period,
      max: todayLocal(),
      view: report?.data
        ? moneyView(report.data, "business", period.period)
        : null,
    },
    { headers: signedIn.headers },
  );
}

export default function Earnings({ loaderData: d }: Route.ComponentProps) {
  return (
    <PublicShell signedIn>
      <section className="cx-flow" aria-labelledby="earnings-h">
        <h1 id="earnings-h" className="cx-h1">
          Earnings
        </h1>
        <p className="cx-sub">
          {d.org === null ? null : `${d.org.name} · `}
          <a href="/my-business">Your business</a>
        </p>
        {d.org === null || d.view === null ? (
          <NoBusiness needsMfa={d.needsMfa} path="/my-business/earnings" />
        ) : (
          <>
            <BusinessPicker
              path="/my-business/earnings"
              businesses={d.businesses}
              current={d.org.id}
            />
            <MoneyView
              view={d.view}
              period={d.period}
              from={d.from}
              to={d.to}
              max={d.max}
              problem={d.problem}
              org={d.businesses.length > 1 ? d.org.id : undefined}
            />
          </>
        )}
      </section>
    </PublicShell>
  );
}
