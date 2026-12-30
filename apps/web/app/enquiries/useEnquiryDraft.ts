import { useCallback, useSyncExternalStore } from "react";

import { isEmptyDraft, toDraft, type EnquiryDraft } from "./draft";

const subscribe = () => () => undefined;
const TTL_MS = 60 * 60 * 1000;

/**
 * "Your message is kept": the draft waits in this browser for an hour, so it
 * survives the sign-in or sign-up round trip, including a confirmation link
 * opened in a new tab (which a per-tab sessionStorage would lose). It is
 * removed as soon as the enquiry is sent, and it never leaves the browser.
 */
export function useEnquiryDraft(listingId: string) {
  const key = `cx-enquiry-draft:${listingId}`;
  const clear = useCallback(() => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing to clear.
    }
  }, [key]);
  const save = useCallback(
    (draft: EnquiryDraft) => {
      if (isEmptyDraft(draft)) {
        clear();
        return;
      }
      try {
        localStorage.setItem(key, JSON.stringify({ draft, at: Date.now() }));
      } catch {
        // Storage can be off (private mode); the sign-in step still works.
      }
    },
    [key, clear],
  );
  const restore = useCallback((): EnquiryDraft | null => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return null;
      const kept = JSON.parse(raw) as { draft?: unknown; at?: unknown };
      const draft = toDraft(kept.draft);
      if (
        typeof kept.at !== "number" ||
        Date.now() - kept.at > TTL_MS ||
        isEmptyDraft(draft)
      ) {
        clear();
        return null;
      }
      return draft;
    } catch {
      return null;
    }
  }, [key, clear]);
  /** Whether one is waiting here; false on the server and while hydrating. */
  const waiting = useSyncExternalStore(
    subscribe,
    () => restore() !== null,
    () => false,
  );
  return { save, restore, clear, waiting };
}
