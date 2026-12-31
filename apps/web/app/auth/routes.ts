import { route, type RouteConfigEntry } from "@react-router/dev/routes";

/** T3 sign-in routes and the personal pages they protect. Spread into app/routes.ts. */
export const authRoutes: RouteConfigEntry[] = [
  route("sign-up", "auth/routes/sign-up.tsx"),
  route("sign-in", "auth/routes/sign-in.tsx"),
  route("auth/callback", "auth/routes/callback.tsx"),
  route("auth/confirm", "auth/routes/confirm.tsx"),
  route("sign-in/check-email", "auth/routes/check-email.tsx"),
  route("sign-in/forgot-password", "auth/routes/forgot-password.tsx"),
  route("sign-in/new-password", "auth/routes/reset-password.tsx"),
  route("sign-out", "auth/routes/sign-out.tsx"),
  route("sign-in/security-code", "auth/routes/mfa.tsx"),
  // Plan step C4: other ways in when the authenticator app is gone.
  route("sign-in/backup-code", "auth/routes/backup-code.tsx"),
  route("sign-in/email-code", "auth/routes/email-code.tsx"),
  route("account/backup-codes", "routes/account.backup-codes.tsx"),
  // B-10 part 2b: the consent page a pending account is sent to (before any signed-in page or action).
  route("sign-up/accept-terms", "auth/routes/terms.tsx"),
  route("account", "auth/routes/account.tsx"),
  // D-098 close my account: the reinstate page and the closed notice.
  route("account/closing", "routes/account.closing.tsx"),
  route("account/closed", "routes/account.closed.tsx"),
  // D-098 "Download my data": the one-time link and its POST download.
  route("account/data/:token", "routes/account.data.$token.ts"),
  route("account/privacy/download", "routes/account.privacy.download.ts"),
  route("account/photo", "routes/account.photo.ts"),
  route("account/business", "routes/account.business.tsx"),
  // D-103: every business this person asked, and one conversation.
  route("account/enquiries", "routes/account.enquiries.tsx"),
  route("account/enquiries/:id", "routes/account.enquiries.$id.tsx"),
  route("account/enquiries/:id/sent", "routes/account.enquiries.$id.sent.tsx"),
  // B4: my bookings and quotes. 404 on the live site for now.
  route("account/bookings", "routes/account.bookings.tsx"),
  // B5: Paystack's test checkout and the way back from it.
  route("account/bookings/payment", "routes/account.bookings.payment.tsx"),
  route("account/receipts/:file", "routes/account.receipts.$file.ts"),
  route("account/bookings/:id", "routes/account.bookings.$id.tsx"),
  route("account/bookings/:id/pay", "routes/account.bookings.$id.pay.tsx"),
  route("account/quotes/:id", "routes/account.quotes.$id.tsx"),
  // Plan step C3: the businesses this person saved.
  route("account/saved", "routes/account.saved.tsx"),
  route("account/saved/ids", "routes/account.saved.ids.ts"),
  route("account/:tab", "routes/account.$tab.tsx"),
  route("my-business/organisation/:orgId", "auth/routes/org.tsx"),
  route("admin", "auth/routes/admin.tsx"),
  // P2-4 (Claude 21): signed-in provider pages.
  route("my-business", "routes/provider.tsx"),
  route("list-your-business", "routes/provider.apply.tsx"),
  route("my-business/reviews", "routes/provider.reviews.tsx"),
  // D-103: customers' enquiries, by whose turn it is, and one conversation.
  route("my-business/enquiries", "routes/provider.enquiries.tsx"),
  route("my-business/enquiries/:id", "routes/provider.enquiries.$id.tsx"),
  // B3: bookings and quotes for the business. 404 on the live site for now.
  route("my-business/bookings", "routes/provider.bookings.tsx"),
  route("my-business/bookings/setup", "routes/provider.bookings.setup.tsx"),
  route("my-business/bookings/:id", "routes/provider.bookings.$id.tsx"),
  route("my-business/quotes/:id", "routes/provider.quotes.$id.tsx"),
  // B7: CarworX's monthly invoices; 404 until commission starts (D-054).
  // B9: earnings and booking history. 404 on the live site for now.
  route("my-business/earnings", "routes/provider.earnings.tsx"),
  route("my-business/history", "routes/provider.history.tsx"),
  route("my-business/history/bookings.csv", "routes/provider.history.csv.ts"),
  route("my-business/invoices", "routes/provider.invoices.tsx"),
  route("my-business/invoices/:file", "routes/provider.invoices.$file.ts"),
  route("my-business/jobs", "routes/provider.jobs.tsx"),
  route("list-your-business/:step", "routes/provider.get-listed.$step.tsx"),
  route(
    "my-business/setup/:task/:step",
    "routes/provider.setup.$task.$step.tsx",
  ),
  // Claude 26: per-day opening hours after listing (owner/manager edit).
  route("my-business/hours/:name", "routes/provider.hours.$publicId.tsx"),
  // Plan step C2: change a live listing.
  route("my-business/listing/:name", "routes/provider.listing.$name.tsx"),
  route(
    "my-business/listing/:name/place",
    "routes/provider.listing.$name.place.tsx",
  ),
  route("join/:token?", "routes/join.$token.tsx"),
  // P2-7 (Claude 21): admin tools, listed admin at aal2 only.
  // A7 (B-21): the ID checks Didit sent for a second look.
  route("admin/money", "routes/admin.money.tsx"),
  route("admin/id-checks", "routes/admin.id-checks.tsx"),
  route("admin/id-checks/:id", "routes/admin.id-checks.$id.tsx"),
  route("admin/reviews", "routes/admin.reviews.tsx"),
  route("admin/reviews/:id", "routes/admin.reviews.$id.tsx"),
  route("admin/listings", "routes/admin.listings.tsx"),
  route("admin/today", "routes/admin.today.tsx"),
  route("admin/listings/:publicId", "routes/admin.listings.$publicId.tsx"),
  route("admin/two-step", "routes/admin.two-step.tsx"),
  route("admin/audit", "routes/admin.audit.tsx"),
  // P2-5 (Claude 22): private demand capture and support cases, aal2 only.
  route("admin/demand", "routes/admin.demand.tsx"),
  route("admin/support", "routes/admin.support.tsx"),
  route("admin/support/:id", "routes/admin.support.$id.tsx"),
];
