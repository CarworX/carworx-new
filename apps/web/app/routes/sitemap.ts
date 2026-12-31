/** The public pages, on the live site only (plan step D1). */
import { CATEGORIES } from "../catalogue/taxonomy";
import { liveSlugs } from "../server/catalogue/public";
import type { Route } from "./+types/sitemap";

const PAGES = ["/", "/fines", "/support", "/privacy", "/terms"];

export async function loader({ context }: Route.LoaderArgs) {
  const config = context.security.config;
  if (config?.environment !== "production")
    return new Response("Not found", { status: 404 });
  let slugs: string[];
  try {
    slugs = await liveSlugs(config);
  } catch {
    return new Response("Try again later", { status: 503 });
  }
  const paths = [
    ...PAGES,
    ...CATEGORIES.map((c) => `/services/${c.slug}`),
    ...slugs.map((s) => `/business/${s}`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${config.appOrigin}${p}</loc></url>`).join("\n")}
</urlset>
`;
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
