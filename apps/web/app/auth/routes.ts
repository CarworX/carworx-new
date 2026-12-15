import { route, type RouteConfigEntry } from "@react-router/dev/routes";

/** T3 sign-in routes and the personal pages they protect. Spread into app/routes.ts. */
export const authRoutes: RouteConfigEntry[] = [
  route("auth/sign-up", "auth/routes/sign-up.tsx"),
  route("auth/sign-in", "auth/routes/sign-in.tsx"),
  route("auth/callback", "auth/routes/callback.tsx"),
  route("auth/confirm", "auth/routes/confirm.tsx"),
  route("auth/check-email", "auth/routes/check-email.tsx"),
  route("auth/forgot-password", "auth/routes/forgot-password.tsx"),
  route("auth/reset-password", "auth/routes/reset-password.tsx"),
  route("auth/sign-out", "auth/routes/sign-out.tsx"),
  route("auth/mfa", "auth/routes/mfa.tsx"),
  // B-10 part 2b: the consent page a pending account is sent to (before any signed-in page or action).
  route("auth/terms", "auth/routes/terms.tsx"),
  route("account", "auth/routes/account.tsx"),
  // D-098 close my account: the reinstate page and the closed notice.
  route("account/closing", "routes/account.closing.tsx"),
  route("account/closed", "routes/account.closed.tsx"),
  // D-098 "Download my data": the one-time link and its POST download.
  route("account/data/:token", "routes/account.data.$token.ts"),
  route("account/privacy/download", "routes/account.privacy.download.ts"),
  route("account/photo", "routes/account.photo.ts"),
  route("account/business", "routes/account.business.tsx"),
  route("account/:tab", "routes/account.$tab.tsx"),
  route("org/:orgId", "auth/routes/org.tsx"),
  route("admin", "auth/routes/admin.tsx"),
  // P2-4 (Claude 21): signed-in provider pages.
  route("provider", "routes/provider.tsx"),
  route("provider/apply", "routes/provider.apply.tsx"),
  route("provider/reviews", "routes/provider.reviews.tsx"),
  route("provider/get-listed/claim", "routes/provider.get-listed.claim.tsx"),
  route("provider/get-listed/:step", "routes/provider.get-listed.$step.tsx"),
  route("provider/setup/:task/:step", "routes/provider.setup.$task.$step.tsx"),
  // Claude 26: per-day opening hours after listing (owner/manager edit).
  route("provider/hours/:publicId", "routes/provider.hours.$publicId.tsx"),
  route("join/:token?", "routes/join.$token.tsx"),
  route("provider/claim/:publicId", "routes/provider.claim.$publicId.tsx"),
  // P2-7 (Claude 21): admin tools, listed admin at aal2 only.
  // A7 (B-21): the ID checks Didit sent for a second look.
  route("admin/id-checks", "routes/admin.id-checks.tsx"),
  route("admin/id-checks/:id", "routes/admin.id-checks.$id.tsx"),
  route("admin/reviews", "routes/admin.reviews.tsx"),
  route("admin/reviews/:id", "routes/admin.reviews.$id.tsx"),
  route("admin/listings", "routes/admin.listings.tsx"),
  route("admin/today", "routes/admin.today.tsx"),
  route("admin/listings/:publicId", "routes/admin.listings.$publicId.tsx"),
  route("admin/claims", "routes/admin.claims.tsx"),
  route("admin/claims/:id", "routes/admin.claims.$id.tsx"),
  route("admin/audit", "routes/admin.audit.tsx"),
  // P2-5 (Claude 22): private demand capture and support cases, aal2 only.
  route("admin/demand", "routes/admin.demand.tsx"),
  route("admin/support", "routes/admin.support.tsx"),
  route("admin/support/:id", "routes/admin.support.$id.tsx"),
  // Phase 3 bookings lane (Claude 24 §5 C7).
  route("book/:listingId", "routes/book.$listingId.tsx"),
  route("bookings", "routes/bookings.tsx"),
  route("bookings/:id", "routes/bookings.$id.tsx"),
  route("quotes/:id", "routes/quotes.$id.tsx"),
  route("provider/bookings", "routes/provider.bookings.tsx"),
  route("provider/quotes/:id", "routes/provider.quotes.$id.tsx"),
  route("provider/resources", "routes/provider.resources.tsx"),
  route("provider/jobs", "routes/provider.jobs.tsx"),
  // Customer payment receipt PDF (Claude 25 §3a (a), D-096).
  route("receipts/:file", "routes/receipts.$file.ts"),
  // Provider invoices and monthly statements, behind G-PAY / D-054 (D-096).
  route("provider/invoices", "routes/provider.invoices.tsx"),
  route("provider/invoices/:file", "routes/provider.invoices.$file.ts"),
];
