import {
  DIDIT_WEBHOOK_PATH,
  dispatchDiditWebhook,
} from "../app/routes/api.identity.didit";
import { FINES_CALLBACK_PATH } from "../app/server/fines/sandbox.server";
import { dispatchFinesCallback } from "../app/routes/api.fines.callback";
import { createRequestHandler } from "react-router";

import { mediaBucket } from "../app/server/media/cover.server";
import {
  makeDiditEraser,
  makeDiditUserEraser,
  purgeDiditSessions,
  purgeDiditUsers,
} from "../app/server/retention/didit-erasure.server";
import { finalEmailSender } from "../app/server/retention/final-email.server";
import {
  pgClient,
  purgeAccounts,
  purgeBookingAddresses,
  purgeMedia,
  runRetention,
} from "../app/server/retention/run";
import {
  issueMonthlyInvoices,
  purgeOldInvoices,
} from "../app/server/receipts/jobs.server";
import {
  MAIL_WEBHOOK_PATH,
  dispatchMailWebhook,
  drainScheduledMail,
} from "../app/server/mail/runtime.server";

import {
  dispatchPaymentWebhook,
  PAYMENT_WEBHOOK_PATH,
  runPaymentJobs,
} from "../app/server/payments/runtime.server";
import { forward, forwardTo } from "../app/server/addresses";
import { listingSlug } from "../app/server/catalogue/public";
import { withFreshSession } from "../app/auth/renew-session.server";
import {
  withSecurityBoundary,
  type SecurityContext,
} from "../app/server/security/boundary";
import { logError } from "../app/server/security/log-error";

declare module "react-router" {
  export interface AppLoadContext {
    cloudflare: {
      env: Env;
      ctx: ExecutionContext;
    };
    /** Set by the T5 security boundary for every request. */
    security: SecurityContext;
    /** False while a page is drawn as the answer to a form post. */
    reading: boolean;
  }
}

// P2-2 search limiter (SQLite Durable Object, D-081).
export { SearchLimiter } from "../app/server/search/limiter";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

function crashed(error: unknown): Response {
  logError(error);
  return new Response(
    '<!doctype html><html lang="en-ZA"><meta charset="utf-8"><title>Something went wrong · CarworX</title><h1>Something went wrong</h1><p>Try again in a moment. <a href="/">Go home</a>.</p>',
    {
      status: 500,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        "Strict-Transport-Security": "max-age=31536000",
      },
    },
  );
}

export default {
  fetch(request, env, ctx) {
    // This exact endpoint uses raw-body Svix authentication instead of a browser
    // CSRF token. All other requests retain the full T5 security boundary.
    const path = new URL(request.url).pathname;
    if (
      path === DIDIT_WEBHOOK_PATH ||
      path.startsWith(DIDIT_WEBHOOK_PATH + "/")
    ) {
      return dispatchDiditWebhook(request, env);
    }
    if (
      path === FINES_CALLBACK_PATH ||
      path.startsWith(FINES_CALLBACK_PATH + "/")
    ) {
      return dispatchFinesCallback(request, env);
    }
    if (path === MAIL_WEBHOOK_PATH) {
      return dispatchMailWebhook(request, env);
    }
    if (path === PAYMENT_WEBHOOK_PATH) {
      return dispatchPaymentWebhook(request, env, (work) => {
        ctx.waitUntil(work);
      });
    }
    // Every request passes the T5 boundary: Origin and CSRF checks before the
    // app runs, cache, cookie, redirect and security headers after it.
    const answer = withSecurityBoundary(
      request,
      env,
      async (checked, security) => {
        const { config } = security;
        // Old and misspelled page addresses go to the one real address first.
        const moved = await forwardTo(checked, (id) =>
          config ? listingSlug(config, id) : Promise.resolve(null),
        );
        if (moved !== null) return forward(moved);
        return withFreshSession(checked, config, (fresh) =>
          requestHandler(fresh, {
            cloudflare: { env, ctx },
            security,
            reading: fresh.method === "GET" || fresh.method === "HEAD",
          }),
        );
      },
    );
    // Anything that gets this far is logged by kind only and shown plainly.
    return answer.catch((error: unknown) => crashed(error));
  },
  // Keep the minute jobs (mail, payments) separate from the daily retention job.
  async scheduled(controller, env, ctx) {
    if (controller.cron === "* * * * *") {
      ctx.waitUntil(runPaymentJobs(env));
      await drainScheduledMail(env);
      return;
    }
    if (controller.cron !== "17 1 * * *")
      throw new Error("Unknown scheduled task");
    const binding = (env as { RETENTION_DB?: { connectionString?: unknown } })
      .RETENTION_DB;
    // Last month's invoices, once; nothing until commission starts (D-054).
    const money = (env as { MONEY_DB?: { connectionString?: unknown } })
      .MONEY_DB;
    if (typeof money?.connectionString === "string")
      ctx.waitUntil(
        issueMonthlyInvoices(money, pgClient).then((issued) => {
          console.log(JSON.stringify({ event: "invoices", issued }));
        }),
      );
    const counts = await runRetention(binding, pgClient);
    console.log(JSON.stringify({ event: "retention", counts }));
    // Cover photo files (D-098): counts only in the log.
    const media = await purgeMedia(binding, pgClient, mediaBucket(env));
    console.log(JSON.stringify({ event: "retention_media", ...media }));
    // Closed accounts past their 14 days (D-098): counts only in the log.
    const accounts = await purgeAccounts(
      binding,
      pgClient,
      await finalEmailSender(env),
    );
    console.log(JSON.stringify({ event: "retention_accounts", ...accounts }));
    // The person first: Didit deletes their checks with them. What is left,
    // for example when that didn't work today, goes check by check.
    const people = await purgeDiditUsers(
      binding,
      pgClient,
      makeDiditUserEraser(env),
    );
    console.log(JSON.stringify({ event: "retention_didit_people", ...people }));
    const didit = await purgeDiditSessions(
      binding,
      pgClient,
      makeDiditEraser(env),
    );
    console.log(JSON.stringify({ event: "retention_didit", ...didit }));
    const addresses = await purgeBookingAddresses(binding, pgClient);
    console.log(JSON.stringify({ event: "retention_addresses", ...addresses }));
    const invoices = await purgeOldInvoices(binding, pgClient);
    console.log(JSON.stringify({ event: "retention_invoices", invoices }));
  },
} satisfies ExportedHandler<Env>;
