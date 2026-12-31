import { createContext, useContext } from "react";

import type { Viewer } from "./viewer";

export interface SiteData {
  viewer: Viewer | null;
  csrf: string;
  /** My fines works here. False hides every link that leads to it. */
  finesOpen?: boolean;
}

/**
 * The root loader's data, provided once by the root App. The default is the
 * signed-out view, so a page rendered on its own (in tests, or before the root
 * loader has data) still renders the header correctly.
 */
export const SiteDataContext = createContext<SiteData>({
  viewer: null,
  csrf: "",
});

/** The root loader always says; a page on its own (a test) shows the links. */
export function useFinesOpen(): boolean {
  return useContext(SiteDataContext).finesOpen ?? true;
}

export function useSiteViewer(): SiteData {
  return useContext(SiteDataContext);
}
