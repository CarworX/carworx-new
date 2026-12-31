import type { ReactNode } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
} from "react-router";

import type { Route } from "./+types/root";
import { canonicalPath } from "./addresses";
import { SiteDataContext } from "./ui/site/useSiteViewer";
import { bookingsOpen } from "./server/bookings/open";
import { sandboxEnabled } from "./server/fines/sandbox.server";
import { SavedProvider } from "./sites/saved";
import { readViewer } from "./ui/site/viewer.server";
import geist from "./styles/fonts/Geist-latin.woff2?url";
import stylesheet from "./styles/app.css?url";
import { NavigationLoader } from "./ui/states/NavigationLoader";
import { NotFound } from "./ui/states/NotFound";

// The Studio stylesheet and the self-hosted text face (G13). Geist is
// preloaded so first paint uses it and layout does not shift (A6 / CLS).
export const links: Route.LinksFunction = () => [
  {
    rel: "preload",
    href: geist,
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  },
  { rel: "stylesheet", href: stylesheet },
];

/**
 * Every page's root data: the signed-in viewer for the site header (read only,
 * never refreshes or writes a cookie; see ui/site/viewer.server.ts) and the
 * CSRF token for the header's sign-out form. A failed read is "signed out".
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const viewer = await readViewer(request, context.security.config).catch(
    () => null,
  );
  return {
    viewer,
    csrf: context.security.csrfToken,
    finesOpen: sandboxEnabled(context.cloudflare.env),
    bookingsOpen: bookingsOpen(context.security.config),
    origin: context.security.config?.appOrigin ?? null,
  };
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    // Page scripts (the home page) set classes on <html> before hydration.
    <html lang="en-ZA" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" sizes="48x48" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon-180.png" />
        <link rel="manifest" href="/site.webmanifest" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  const { pathname, search } = useLocation();
  const canonical = canonicalPath(pathname, search);
  return (
    <SiteDataContext value={loaderData}>
      {loaderData.origin !== null && canonical !== null ? (
        <link rel="canonical" href={`${loaderData.origin}${canonical}`} />
      ) : null}
      <SavedProvider signedIn={loaderData.viewer !== null}>
        <Outlet />
      </SavedProvider>
      <NavigationLoader />
    </SiteDataContext>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  // The D-041 404: the dot-grid lens.
  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <>
        <title>Page not found · CarworX</title>
        <meta name="robots" content="noindex" />
        <NotFound />
      </>
    );
  }

  // No stack traces or error messages are rendered, in any mode.
  const details =
    isRouteErrorResponse(error) && error.statusText
      ? error.statusText
      : "An unexpected error occurred.";
  return (
    <main className="cx-canvas grid min-h-dvh place-items-center p-4 text-center">
      <div>
        <h1 className="cx-h1">Something went wrong</h1>
        <p className="type-body text-muted mt-2">{details}</p>
        <p className="type-body mt-4">
          Try again in a moment. If it keeps happening,{" "}
          <a href="/support">contact support</a> or <a href="/">go home</a>.
        </p>
      </div>
    </main>
  );
}
