import { redirect } from "react-router";

/**
 * Forwards a page asked for by a business's former address (or its ID) to the
 * current one, keeping the rest of the path and the query. Never while
 * answering a form post: a redirect there would drop the answer.
 */
export function toRealAddress(
  request: Request,
  context: { reading: boolean },
  asked: string,
  listing: { slug?: string | null | undefined },
): void {
  const { slug } = listing;
  if (!context.reading || !slug || slug === asked) return;
  const url = new URL(request.url);
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
  throw redirect(
    `${url.pathname.replace(`/${asked}`, `/${slug}`)}${url.search}`,
    { status: 308, headers: { "Cache-Control": "private, no-store" } },
  );
}
