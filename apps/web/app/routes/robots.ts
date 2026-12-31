/** Search engines: only the live site is open to them (plan step D1). */
import type { Route } from "./+types/robots";

const PRIVATE = [
  "/account",
  "/admin",
  "/auth",
  "/api",
  "/fines/mine",
  "/fines/confirm-id",
  "/join",
  "/my-business",
  "/sign-in",
  "/sign-up",
];

export function loader({ context }: Route.LoaderArgs) {
  const config = context.security.config;
  const lines =
    config?.environment === "production"
      ? [
          "User-agent: *",
          ...PRIVATE.map((p) => `Disallow: ${p}`),
          `Sitemap: ${config.appOrigin}/sitemap.xml`,
        ]
      : ["User-agent: *", "Disallow: /"];
  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
