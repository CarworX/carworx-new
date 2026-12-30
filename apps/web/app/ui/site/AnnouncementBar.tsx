export interface Announcement {
  text: string;
  link?: { href: string; label: string };
}

/**
 * The announcement every page shows, or null for none. Set it here to put a
 * slim bar across the top of the whole site; a page can pass its own instead.
 */
export const SITE_ANNOUNCEMENT: Announcement | null = null;

/** The bar above the site header (D-104). Draws nothing when there is no news. */
export function AnnouncementBar({
  announcement = SITE_ANNOUNCEMENT,
}: {
  announcement?: Announcement | null;
}) {
  if (announcement === null) return null;
  const { text, link } = announcement;
  return (
    <aside aria-label="Announcement" className="cx-announce">
      <p>
        {text}
        {link ? (
          <>
            {" "}
            <a href={link.href}>
              {link.label} <span aria-hidden="true">›</span>
            </a>
          </>
        ) : null}
      </p>
    </aside>
  );
}
