/**
 * The save heart (plan step C3). The page never says which businesses are
 * saved; a signed-in browser asks once for its own list and fills the hearts.
 * Signed out, or before scripts run, the heart is a plain link or form.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { useSiteViewer } from "../ui/site/useSiteViewer";

export const SAVED_PATH = "/account/saved";

interface Saved {
  ids: ReadonlySet<string>;
  /** Called by a heart on the page: the list is fetched once, when needed. */
  want: () => void;
  mark: (id: string, on: boolean) => void;
}

const NONE: ReadonlySet<string> = new Set();
const SavedContext = createContext<Saved>({
  ids: NONE,
  want: () => undefined,
  mark: () => undefined,
});

export function SavedProvider({
  signedIn,
  children,
}: {
  signedIn: boolean;
  children: ReactNode;
}) {
  // Keyed, so signing out or in never keeps the last person's list.
  return <Provider key={signedIn ? "in" : "out"}>{children}</Provider>;
}

function Provider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState(NONE);
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    const stop = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`${SAVED_PATH}/ids`, {
          signal: stop.signal,
          headers: { Accept: "application/json" },
        });
        if (!response.ok || response.redirected) return;
        const found: { ids: string[] } = await response.json();
        // A heart pressed while this was loading stays pressed.
        setIds((now) => new Set([...found.ids, ...now]));
      } catch {
        // The hearts stay empty; pressing one still saves it.
      }
    })();
    return () => {
      stop.abort();
    };
  }, [wanted]);
  const want = useCallback(() => {
    setWanted(true);
  }, []);
  const mark = useCallback((id: string, on: boolean) => {
    setIds((now) => {
      const next = new Set(now);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ ids, want, mark }), [ids, want, mark]);
  return <SavedContext value={value}>{children}</SavedContext>;
}

function Heart({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
      fill={on ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    >
      <path d="M10 17S2.8 12.7 2.8 7.6A3.9 3.9 0 0 1 10 5.5a3.9 3.9 0 0 1 7.2 2.1C17.2 12.7 10 17 10 17Z" />
    </svg>
  );
}

/** The heart on a card, or with words on the business page. */
export function SaveButton({
  id,
  name,
  words = false,
}: {
  id: string;
  name: string;
  words?: boolean;
}) {
  const { viewer, csrf } = useSiteViewer();
  const { ids, want, mark } = useContext(SavedContext);
  const [failed, setFailed] = useState("");
  const signedIn = viewer !== null;
  useEffect(() => {
    if (signedIn) want();
  }, [signedIn, want]);
  const on = ids.has(id);
  const className = words ? "cx-btn secondary cx-save-words" : "cx-save";
  if (!signedIn)
    return (
      <a
        className={className}
        href={`${SAVED_PATH}?add=${id}`}
        aria-label={`Save ${name}`}
        rel="nofollow"
      >
        <Heart on={false} />
        {words ? "Save" : null}
      </a>
    );
  const send = async () => {
    mark(id, !on);
    setFailed("");
    const body = new URLSearchParams({
      csrf,
      listing: id,
      intent: on ? "remove" : "save",
    });
    let problem = "That didn't work. Please try again.";
    try {
      const response = await fetch(`${SAVED_PATH}/ids`, {
        method: "POST",
        body,
      });
      if (response.ok && !response.redirected) return;
      if (response.status === 409)
        problem = "Your list is full. Remove one first.";
      else if (response.redirected) problem = "Please sign in again.";
    } catch {
      // Offline: said below.
    }
    mark(id, on);
    setFailed(problem);
  };
  return (
    <form
      method="post"
      action={SAVED_PATH}
      className={words ? undefined : "cx-save-form"}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <input type="hidden" name="csrf" value={csrf} />
      <input type="hidden" name="listing" value={id} />
      <button
        type="submit"
        name="intent"
        value={on ? "remove" : "save"}
        className={className}
        aria-label={words ? undefined : `Save ${name}`}
        aria-pressed={on}
      >
        <Heart on={on} />
        {words ? (on ? "Saved" : "Save") : null}
      </button>
      <span role="status" className={failed ? "cx-save-note" : "sr-only"}>
        {failed}
      </span>
    </form>
  );
}
