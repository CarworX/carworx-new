/** The hearts' own list, and saving without leaving the page (C3). */
import { requireSignedIn } from "../auth/session.server";
import { changeSaved, SAVED_STATUS, savedIds } from "../server/saved.server";
import type { Route } from "./+types/account.saved.ids";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { supabase, headers } = await requireSignedIn(
    request,
    context.security,
  );
  const ids = await savedIds(supabase);
  headers.set("Cache-Control", "private, no-store");
  return Response.json(
    { ids: ids ?? [] },
    { status: ids === null ? 503 : 200, headers },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const { supabase, headers } = await requireSignedIn(
    request,
    context.security,
  );
  const result = await changeSaved(supabase, await request.formData());
  return Response.json({ result }, { status: SAVED_STATUS[result], headers });
}
