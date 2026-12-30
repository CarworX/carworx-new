import { Fragment } from "react";

/** The breadcrumb above a page heading; the last item is the current page. */
export function Crumbs({
  items,
}: {
  items: readonly { label: string; href?: string }[];
}) {
  return (
    <nav aria-label="Breadcrumb" className="cx-crumbs">
      {items.map((item, i) => (
        <Fragment key={item.label}>
          {i > 0 ? <span aria-hidden="true"> / </span> : null}
          {item.href ? (
            <a href={item.href}>{item.label}</a>
          ) : (
            <span aria-current="page">{item.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
