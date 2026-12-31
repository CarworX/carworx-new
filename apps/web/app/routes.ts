import { index, route, type RouteConfig } from "@react-router/dev/routes";

import { authRoutes } from "./auth/routes";

// File names keep the addresses these pages had before 31 December 2026
// (p, c, provider, demand); old addresses forward (server/addresses.ts).
export default [
  index("routes/home.tsx"),
  route("healthz", "routes/healthz.ts"),
  // P2-2 server search (Claude 19). JSON only; no page yet (P2-3).
  route("api/search", "routes/api.search.ts"),
  route("api/location", "routes/api.location.ts"),
  // P2-3 public pages (Claude 20). Server-rendered; work without JavaScript.
  route("search", "routes/search.tsx"),
  route("search/location", "routes/search.location.tsx"),
  route("search/map", "routes/search.map.ts"),
  route("services/:category", "routes/c.$category.tsx"),
  route("business/:name", "routes/p.$publicId.tsx"),
  // D-103: ask this business for a price (approved screen 1).
  route("business/:name/enquiry", "routes/p.$publicId.enquiry.tsx"),
  // B4: pick a service and a time. 404 on the live site for now.
  route("business/:name/book", "routes/p.$publicId.book.tsx"),
  route("business/:name/review", "routes/p.$publicId.review.tsx"),
  route(
    "business/:name/reviews/:reviewId/report",
    "routes/p.$publicId.reviews.$reviewId.report.tsx",
  ),
  // Finish-build PR 3 (D-098): cover photos from the R2 bucket MEDIA.
  route("media/covers/:file", "routes/media.covers.$file.ts"),
  route("fines", "routes/fines.tsx"),
  route("fines/mine", "routes/fines.mine.tsx"),
  // A6: confirm your ID before your fines show (K2 Didit session, decided by webhook).
  route("fines/confirm-id", "routes/fines.verify.tsx"),
  // A6: payments: before paying, waiting for the issuer, and the receipt.
  route("fines/mine/payments", "routes/fines.payments.tsx"),
  route("fines/mine/payments/:id", "routes/fines.payments.$id.tsx"),
  route(
    "fines/mine/payments/:id/checkout",
    "routes/fines.payments.$id.checkout.tsx",
  ),
  route(
    "fines/mine/payments/:id/receipt.pdf",
    "routes/fines.payments.$id.receipt.ts",
  ),
  // A6: one notice on this ID: its details and a single payment.
  route("fines/mine/:id", "routes/fines.$id.tsx"),
  // P2-5 visitor forms (Claude 22). The enquiry form is /business/:name/enquiry.
  route("notify-me", "routes/demand.tsx"),
  route("support", "routes/support.tsx"),
  // G-PROD E1 and E2: rendered from planning/legal/ (drafts until approved).
  route("robots.txt", "routes/robots.ts"),
  route("sitemap.xml", "routes/sitemap.ts"),
  route("privacy", "routes/privacy.tsx"),
  route("terms", "routes/terms.tsx"),
  // Review tool: guarded by routes/_dev.guard.ts (404 outside local/staging).
  route("_dev/components", "routes/_dev.components.tsx"),
  ...authRoutes,
  // Unmatched paths are a real 404; root.tsx's ErrorBoundary draws the
  // D-041 lens page.
] satisfies RouteConfig;
