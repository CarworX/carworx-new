import { ButtonLink } from "../Button";
import { StatusNote } from "../Note";

/** Which business the page is about, when someone runs more than one. */
export function BusinessPicker({
  path,
  businesses,
  current,
}: {
  path: string;
  businesses: { id: string; name: string }[];
  current: string;
}) {
  if (businesses.length < 2) return null;
  return (
    <nav aria-label="Your businesses" className="cx-actions">
      {businesses.map((b) => (
        <a
          key={b.id}
          className="cx-chip"
          href={`${path}?org=${b.id}`}
          aria-current={b.id === current ? "true" : undefined}
        >
          {b.name}
        </a>
      ))}
    </nav>
  );
}

export function NoBusiness({
  needsMfa,
  path,
}: {
  needsMfa: boolean;
  path: string;
}) {
  return needsMfa ? (
    <>
      <StatusNote tone="warn" title="Finish two-step sign-in to see this.">
        Your business asks its team to use it.
      </StatusNote>
      <div>
        <ButtonLink
          size="sm"
          href={`/sign-in/security-code?returnTo=${encodeURIComponent(path)}`}
        >
          Two-step sign-in
        </ButtonLink>
      </div>
    </>
  ) : (
    <div className="cx-empty center">
      <h2>Only owners and managers see this.</h2>
      <ButtonLink href="/my-business">Your business</ButtonLink>
    </div>
  );
}
