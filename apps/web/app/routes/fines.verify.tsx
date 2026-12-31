/**
 * /fines/confirm-id: confirm your ID before your traffic fines show (A6, B-21).
 *
 * The screen is decided from my_identity_status (fines/identity-view.ts). The
 * check runs in a Didit frame on this page. The webhook decides the result; a
 * message from the frame never does, so the page polls until the server says
 * otherwise.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { data, Link, useRevalidator } from "react-router";

import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import errorIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-error.svg?url";
import pausedIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-paused.svg?url";
import reviewIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-review.svg?url";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn, type SignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { dateAndTime } from "../fines/fine-view";
import {
  identityView,
  MAX_TRIES,
  parseIdentityRow,
  type IdentityView,
} from "../fines/identity-view";
import { DiditFrame } from "../fines/DiditFrame";
import { sandboxEnabled } from "../server/fines/sandbox.server";
import { createIdentitySession } from "../server/identity/didit.server";
import {
  clearIdentityCookie,
  hasIdentityCookie,
  identityCookie,
  readIdentityCookie,
} from "../server/identity/session-cookie";
import { Mark } from "../ui/brand/Lockup";
import { Button } from "../ui/Button";
import { ConsentCheckbox } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { useHydrated } from "../ui/useHydrated";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/fines.verify";

export const meta: Route.MetaFunction = () => [
  { title: "Confirm it's you · CarworX" },
  { name: "robots", content: "noindex" },
];

const VERIFY_PATH = "/fines/confirm-id";
/** How often the checking screen asks the server for the result. */
const POLL_MS = 5000;

/** The screen from the server, or null when the status could not be read. */
async function readView(auth: SignedIn): Promise<IdentityView | null> {
  const result: { data: unknown; error: unknown } =
    await auth.supabase.rpc("my_identity_status");
  if (result.error !== null || !Array.isArray(result.data)) return null;
  return identityView(parseIdentityRow(result));
}

/** The first name from Google or the sign-up name, when there is one. */
function firstNameOf(auth: SignedIn): string | null {
  const meta = auth.user.user_metadata as Record<string, unknown> | undefined;
  const full = meta?.["full_name"] ?? meta?.["name"];
  if (typeof full !== "string" || full.trim() === "") return null;
  return full.trim().split(/\s+/)[0] ?? null;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  if (!sandboxEnabled(context.cloudflare.env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  auth.headers.set("Cache-Control", "private, no-store");
  const open = readIdentityCookie(request, auth.user.id);
  // A failed read decides nothing: an open check stays on screen and the next
  // poll asks again.
  const view: IdentityView =
    (await readView(auth)) ??
    (open === null ? { kind: "intro" } : { kind: "checking" });
  // Only an unfinished check can be continued; any other state ends the cookie.
  const sessionUrl = view.kind === "checking" ? open : null;
  if (sessionUrl === null && hasIdentityCookie(request))
    auth.headers.append("Set-Cookie", clearIdentityCookie());
  return data(
    {
      csrf: context.security.csrfToken,
      view,
      sessionUrl,
      firstName: firstNameOf(auth),
    },
    { headers: auth.headers },
  );
}

/** The loader's cache rule and cookies must reach the page itself. */
export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  auth.headers.set("Cache-Control", "private, no-store");
  const form = await request.formData();
  if (form.get("intent") !== "start" || form.get("consent") !== "on")
    return data({ problem: "consent" }, { status: 400, headers: auth.headers });
  let url: string;
  try {
    ({ url } = await createIdentitySession(env, auth.user.id));
  } catch {
    // Unavailable (not configured here, or the provider did not answer): say so,
    // and do not start a second check.
    return data(
      { problem: "unavailable" },
      { status: 409, headers: auth.headers },
    );
  }
  auth.headers.append("Set-Cookie", identityCookie(auth.user.id, url));
  throwRedirect(VERIFY_PATH, auth.headers);
}

/** The consent box and the start button; the button waits for the box. */
function StartForm({ csrf, label }: { csrf: string; label: string }) {
  const [ticked, setTicked] = useState(false);
  const hydrated = useHydrated();
  return (
    <form method="post" className="cx-verify-start">
      <CsrfField token={csrf} />
      <input type="hidden" name="intent" value="start" />
      <ConsentCheckbox
        name="consent"
        required
        onChange={(checked) => {
          setTicked(checked);
        }}
      >
        I agree that Didit, in the European Union (Ireland), may use my ID
        photo, my selfie and measurements of my face to check who I am for
        CarworX. I also agree that CarworX may use the result to look up my
        traffic fines, which are about alleged offences.
      </ConsentCheckbox>
      <Button
        type="submit"
        variant="primary"
        block
        disabled={hydrated && !ticked}
      >
        {label}
      </Button>
      {!ticked ? (
        <p className="cx-small">Tick the box above to continue.</p>
      ) : null}
    </form>
  );
}

/** The tries meter: one bar per try, the used ones red, then the words. */
function Tries({ used, children }: { used: number; children: ReactNode }) {
  return (
    <p className="cx-tries">
      {Array.from({ length: MAX_TRIES }, (_, i) => (
        <i key={i} className={i < used ? "used" : ""} aria-hidden="true" />
      ))}
      <span>{children}</span>
    </p>
  );
}

export default function VerifyFines({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { view, csrf, firstName, sessionUrl } = loaderData;
  const revalidator = useRevalidator();
  // What this person did with the frame for one session address.
  const [ended, setEnded] = useState<{
    url: string;
    how: "done" | "left";
  } | null>(null);
  const finish = useCallback(
    (how: "done" | "left") => {
      if (sessionUrl !== null) setEnded({ url: sessionUrl, how });
    },
    [sessionUrl],
  );
  const onDone = useCallback(() => {
    finish("done");
  }, [finish]);
  const onLeave = useCallback(() => {
    finish("left");
  }, [finish]);
  const how = ended !== null && ended.url === sessionUrl ? ended.how : null;
  const framed =
    view.kind === "checking" && sessionUrl !== null && how === null;

  // The frame that held the focus is gone: move it to what replaced it.
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (how !== null)
      section.current?.querySelector<HTMLElement>("#verify-h")?.focus();
  }, [how]);

  // While the check runs, ask the server again; the webhook decides the result.
  useEffect(() => {
    if (view.kind !== "checking" && view.kind !== "in_review") return;
    const timer = setInterval(() => {
      void revalidator.revalidate();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [view.kind, revalidator]);

  const problem = actionData?.problem;
  return (
    <PublicShell signedIn>
      <section
        ref={section}
        className={`cx-verify cx-flow ${framed ? "cx-verify-framed" : "cx-narrow"}`}
        aria-labelledby="verify-h"
      >
        {problem === "consent" ? (
          <StatusNote tone="err" title="Tick the box to continue.">
            We need your agreement before Didit checks your ID.
          </StatusNote>
        ) : null}
        {problem === "unavailable" ? (
          <StatusNote tone="err" title="We couldn't start a new ID check.">
            Try again in a moment, or contact support.
          </StatusNote>
        ) : null}

        {view.kind === "intro" ? (
          <>
            <h1 id="verify-h" className="cx-h1">
              Confirm it&apos;s you.{" "}
              <span className="grey">Once, then your fines show here.</span>
            </h1>
            <div className="cx-card cx-flow">
              <p>
                Traffic fines are linked to your ID number, so we need to know
                it&apos;s really you before we show them. It takes about two
                minutes on your phone.
              </p>
              <ol className="cx-steps timeline cx-verify-steps">
                <li>
                  <span className="k" aria-hidden="true">
                    1
                  </span>
                  <div>
                    <strong>Photograph your ID</strong>
                    <span>
                      Front of your smart ID card, the photo page of your green
                      ID book, or your driver&apos;s licence card.
                    </span>
                  </div>
                </li>
                <li>
                  <span className="k" aria-hidden="true">
                    2
                  </span>
                  <div>
                    <strong>Take a quick selfie</strong>
                    <span>
                      A short video check that you&apos;re a real person,
                      matched to the photo on your ID.
                    </span>
                  </div>
                </li>
                <li>
                  <span className="k" aria-hidden="true">
                    3
                  </span>
                  <div>
                    <strong>Come back here</strong>
                    <span>
                      Most checks finish in under a minute. Your fines appear
                      straight after.
                    </span>
                  </div>
                </li>
              </ol>
              <ul className="cx-docs" aria-label="Accepted documents">
                <li>Smart ID card</li>
                <li>Green ID book</li>
                <li>Driver&apos;s licence</li>
              </ul>
              <div className="cx-privacy">
                <StatusNote title="Your photos stay with our verification partner.">
                  Both steps happen on the secure screen of Didit, our
                  verification partner in Ireland. Didit measures your face to
                  check that it matches your ID, and compares it with other
                  people who did a CarworX ID check. CarworX doesn&apos;t keep
                  your ID photo or selfie. If Didit isn&apos;t sure, one of our
                  admins may look at them in Didit&apos;s system. We keep only
                  the result and the last 4 digits of your ID number, and use
                  them only to find and pay your fines. They are never shown to
                  businesses.
                </StatusNote>
                <p className="cx-small">
                  You don&apos;t have to agree: everything except My fines works
                  without it. When you close your account, we also tell Didit to
                  delete you there. More in our{" "}
                  <Link to="/privacy">privacy notice</Link>. This wording is a
                  draft, not yet approved.
                </p>
              </div>
              <StartForm csrf={csrf} label="Start verification" />
              <p className="cx-small">
                Opens Didit&apos;s secure screen on this page. On a computer,
                you can scan a code to continue on your phone.
              </p>
            </div>
          </>
        ) : null}

        {framed ? (
          <>
            <h1 id="verify-h" className="cx-h3">
              Confirm it&apos;s you
            </h1>
            <DiditFrame
              sessionUrl={sessionUrl}
              onDone={onDone}
              onLeave={onLeave}
            />
          </>
        ) : null}

        {view.kind === "checking" && how === "left" ? (
          <div className="cx-card cx-flow">
            <h1 id="verify-h" className="cx-h3" tabIndex={-1}>
              Your ID check is still open.
            </h1>
            <p>
              Continue where you stopped; it doesn&apos;t use another try. If
              you finished on your phone, the result shows here by itself.
            </p>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setEnded(null);
              }}
            >
              Continue the check
            </Button>
          </div>
        ) : null}

        {view.kind === "checking" && !framed && how !== "left" ? (
          <div className="cx-card cx-waiting">
            <div className="cx-spin" aria-hidden="true">
              <Mark />
            </div>
            <h1 id="verify-h" className="cx-h3" tabIndex={-1}>
              Checking…
            </h1>
            <p>
              {firstName !== null ? `Thanks, ${firstName}. ` : "Thanks. "}
              This usually takes under a minute. This page updates by itself, so
              you can leave it and come back to see the result.
            </p>
            <ol
              className="cx-steps timeline cx-verify-steps"
              aria-label="Progress"
            >
              <li className="done">
                <span className="k" aria-hidden="true">
                  ✓
                </span>
                <div>
                  <strong>ID photographed</strong>
                </div>
              </li>
              <li className="done">
                <span className="k" aria-hidden="true">
                  ✓
                </span>
                <div>
                  <strong>Selfie taken</strong>
                </div>
              </li>
              <li className="now" aria-current="step">
                <span className="k" aria-hidden="true">
                  3
                </span>
                <div>
                  <strong>Didit is checking</strong>
                </div>
              </li>
            </ol>
          </div>
        ) : null}

        {view.kind === "approved" ? (
          <div className="cx-status">
            <img src={sentIll} alt="" width={180} height={128} />
            <div>
              <h1 id="verify-h">You&apos;re verified.</h1>
              <p>
                {view.last4 === null
                  ? "Your ID is confirmed. "
                  : `Your ID ending ${view.last4} is confirmed. `}
                We&apos;re looking up your fines now.
              </p>
            </div>
            <div className="more">
              <StatusNote tone="ok" title="Done once, for good.">
                You won&apos;t need to do this again unless you change your ID
                number.
              </StatusNote>
              <div className="cx-actions">
                <Link className="cx-btn primary" to="/fines/mine">
                  See my fines
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        {view.kind === "in_review" ? (
          <div className="cx-status">
            <img src={reviewIll} alt="" width={180} height={128} />
            <div>
              <h1 id="verify-h">A person is checking it.</h1>
              <p>
                Didit passed most checks but asked for a second look. Usually
                within one business day.
              </p>
            </div>
            <div className="more">
              <ol
                className="cx-steps timeline cx-verify-steps"
                aria-label="Progress"
              >
                <li className="done">
                  <span className="k" aria-hidden="true">
                    ✓
                  </span>
                  <div>
                    <strong>Photos taken on Didit</strong>
                    {view.startedAt === null ? null : (
                      <span>{dateAndTime(view.startedAt)}</span>
                    )}
                  </div>
                </li>
                <li className="done">
                  <span className="k" aria-hidden="true">
                    ✓
                  </span>
                  <div>
                    <strong>Automatic checks</strong>
                    <span>One needs a second look.</span>
                  </div>
                </li>
                <li className="now" aria-current="step">
                  <span className="k" aria-hidden="true">
                    3
                  </span>
                  <div>
                    <strong>Our team decides</strong>
                    <span>We&apos;ll email you either way.</span>
                  </div>
                </li>
              </ol>
              <div className="cx-actions">
                <Link className="cx-btn outlined" to="/">
                  Back to home
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        {view.kind === "declined" ? (
          <div className="cx-status">
            <img src={errorIll} alt="" width={180} height={128} />
            <div>
              <h1 id="verify-h">We couldn&apos;t confirm your ID.</h1>
              <p>
                Nothing is wrong with your account. It usually works on the next
                try.
              </p>
            </div>
            <div className="more">
              <StatusNote tone="err" title="Why">
                {view.reason}
              </StatusNote>
              <Tries used={view.used}>
                Try {view.used} of {MAX_TRIES} used · {view.left} left
              </Tries>
              <StartForm csrf={csrf} label="Try again" />
              <div className="cx-actions">
                <Link className="cx-btn outlined" to="/support">
                  Contact support
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        {view.kind === "locked" ? (
          <div className="cx-status">
            <img src={pausedIll} alt="" width={180} height={128} />
            <div>
              <h1 id="verify-h">
                We couldn&apos;t confirm it after {MAX_TRIES} tries.
              </h1>
              <p>Our team will help you finish it another way.</p>
            </div>
            <div className="more">
              <StatusNote tone="err" title="Last reason">
                {view.reason}
              </StatusNote>
              <Tries used={MAX_TRIES}>
                {MAX_TRIES} of {MAX_TRIES} tries used
              </Tries>
              <p className="cx-small">
                Contact support and we&apos;ll check it with you.
                {view.reference === null ? null : (
                  <>
                    {" "}
                    Reference <b>{view.reference}</b>.
                  </>
                )}
              </p>
              <div className="cx-actions">
                <Link className="cx-btn primary" to="/support">
                  Contact support
                </Link>
                <Link className="cx-btn outlined" to="/">
                  Back to home
                </Link>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </PublicShell>
  );
}
