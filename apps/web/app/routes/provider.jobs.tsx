/**
 * /my-business/jobs: the jobs given to the signed-in team member. A mobile
 * job's full address opens only on request, only for the people on the job,
 * and each time is logged in the database.
 */
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { senderOf } from "../enquiries/view";
import { bookingPage } from "../server/bookings/business.server";
import {
  BOOKING_PROBLEM_TEXT,
  bookingProblem,
  problemStatus,
  rpc,
  UUID,
  whenRange,
  type BookingProblem,
} from "../server/bookings/shared";
import { Button, ButtonLink } from "../ui/Button";
import { StatusLabel } from "../ui/Chip";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.jobs";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Your jobs · CarworX" },
  { name: "robots", content: "noindex" },
];

interface Job {
  booking_id: string;
  starts_at: string;
  ends_at: string;
  state: "confirmed" | "completed";
  suburb: string | null;
  mobile: boolean;
  service: string;
  business: string;
  customer_name: string | null;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const [jobs, mine] = await Promise.all([
    rpc<Job[]>(signedIn.supabase, "my_jobs"),
    rpc<{ mfa_satisfied: boolean }[]>(signedIn.supabase, "my_org_memberships"),
  ]);
  if (jobs.error !== null || mine.error !== null)
    throwStatus(503, signedIn.headers);
  return data(
    {
      csrf: context.security.csrfToken,
      needsMfa: (mine.data ?? []).some((m) => !m.mfa_satisfied),
      jobs: (jobs.data ?? []).map((j) => ({
        id: j.booking_id,
        service: j.service,
        facts: [
          whenRange(j.starts_at, j.ends_at),
          j.mobile ? `At the customer, ${j.suburb ?? ""}` : "At the workshop",
          j.customer_name === null ? null : senderOf(j.customer_name).short,
          j.business,
        ].filter((fact) => fact !== null),
        mobile: j.mobile,
        done: j.state === "completed",
      })),
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const signedIn = await bookingPage(request, context.security);
  const booking = field(await request.formData(), "booking");
  const reply = (
    problem: BookingProblem | null,
    address: { address: string; access_notes: string | null } | null = null,
  ) =>
    data(
      { booking, problem, address },
      {
        status: problem === null ? 200 : problemStatus(problem),
        headers: signedIn.headers,
      },
    );
  if (!UUID.test(booking)) return reply("invalid_input");
  const found = await rpc<{ address: string; access_notes: string | null }[]>(
    signedIn.supabase,
    "job_address",
    { p_booking: booking },
  );
  if (found.error !== null) return reply(bookingProblem(found.error));
  const row = found.data?.[0];
  return row === undefined ? reply("not_found") : reply(null, row);
}

export default function Jobs({ loaderData, actionData }: Route.ComponentProps) {
  const { csrf, jobs, needsMfa } = loaderData;
  const busy = useNavigation().state !== "idle";
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="jobs-h">
        <h1 id="jobs-h" className="cx-h1">
          Your jobs
        </h1>
        <p className="cx-sub">
          Work you were given, the soonest first.{" "}
          <a href="/my-business">Your business</a>
        </p>
        {needsMfa ? (
          <>
            <StatusNote
              tone="warn"
              title="Finish two-step sign-in to see every job."
            >
              Your business asks its team to use it.
            </StatusNote>
            <div>
              <ButtonLink
                size="sm"
                href="/sign-in/security-code?returnTo=%2Fmy-business%2Fjobs"
              >
                Two-step sign-in
              </ButtonLink>
            </div>
          </>
        ) : null}
        {jobs.length === 0 && !needsMfa ? (
          <div className="cx-empty center">
            <h2>No jobs yet.</h2>
            <p>When a manager adds you to a booking, it shows here.</p>
          </div>
        ) : null}
        {jobs.map((j) => {
          const answer = actionData?.booking === j.id ? actionData : undefined;
          return (
            <article key={j.id} className="cx-card cx-flow" data-booking={j.id}>
              <div className="cx-actions">
                <h2 className="cx-h3">{j.service}</h2>
                <StatusLabel tone={j.done ? "info" : "ok"}>
                  {j.done ? "Done" : "Confirmed"}
                </StatusLabel>
              </div>
              <p className="type-body">{j.facts.join(" · ")}</p>
              {j.mobile ? (
                answer?.address ? (
                  <StatusNote title={answer.address.address}>
                    {answer.address.access_notes ?? "No notes about access."}{" "}
                    Opening an address is logged.
                  </StatusNote>
                ) : (
                  <Form method="post">
                    <CsrfField token={csrf} />
                    <input type="hidden" name="booking" value={j.id} />
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      busy={busy}
                    >
                      Show the address
                    </Button>
                  </Form>
                )
              ) : null}
              {answer?.problem ? (
                <StatusNote tone="err" title="We can't show the address.">
                  {answer.problem === "mfa_required" ||
                  answer.problem === "unavailable"
                    ? BOOKING_PROBLEM_TEXT[answer.problem]
                    : "You may have been taken off this job, or it is closed."}
                </StatusNote>
              ) : null}
            </article>
          );
        })}
      </section>
    </PublicShell>
  );
}
