import { ButtonLink } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { StatusNote } from "../ui/Note";
import { setupHref, type TeamRole } from "./forms";
import "./setup.css";

export function SetupHub({
  org,
  name,
  role,
  live,
  hoursListing,
  configuredHours,
  hasTeam,
  hasCover = false,
  bookings = false,
}: {
  org: string;
  name: string;
  role: TeamRole | undefined;
  live: boolean;
  /** A live listing whose opening hours the "Opening hours" task opens. */
  hoursListing?: string | undefined;
  configuredHours: boolean | null;
  hasTeam: boolean;
  /** A listing of this business has a cover photo (D-098). */
  hasCover?: boolean;
  /** Bookings are open here (not yet on the live site). */
  bookings?: boolean;
}) {
  if (role === "staff")
    return (
      <div className="cx-setup-hub mt-4" data-staff-home>
        <div>
          <p className="type-label text-quiet">{name} · Staff</p>
          <h3 className="type-title">You're on the team</h3>
        </div>
        <div className="cx-setup-tasks">
          <section className="cx-setup-card">
            <h4 className="type-heading">Your requests</h4>
            {bookings ? (
              <>
                <p className="type-body">
                  Jobs a manager gives you are on your list.
                </p>
                <div>
                  <ButtonLink href="/my-business/jobs">Your jobs</ButtonLink>
                </div>
              </>
            ) : (
              <StatusNote title="Bookings are coming later">
                Requests assigned to you will appear here when bookings open.
              </StatusNote>
            )}
          </section>
          <section className="cx-setup-card">
            <h4 className="type-heading">Your work and availability</h4>
            <p className="type-body">
              Tell your team which services you offer and which days you usually
              work.
            </p>
            <div>
              <ButtonLink href={setupHref(org, "profile")} variant="outline">
                Your services and days
              </ButtonLink>
            </div>
          </section>
        </div>
      </div>
    );
  if (!live) return null;
  const tasks: {
    task: string;
    title: string;
    description: string;
    icon: IconName;
    status: string;
    ready?: boolean;
    href?: string;
  }[] = [
    ...(hoursListing
      ? [
          {
            task: "hours",
            title: "Opening hours",
            description: "Set each day's opening and closing times.",
            icon: "clock" as const,
            status:
              configuredHours === null
                ? "Status unavailable"
                : configuredHours
                  ? "Saved"
                  : "Set hours",
            ready: configuredHours === true,
            href: `/my-business/hours/${hoursListing}`,
          },
        ]
      : []),
    {
      task: "team",
      title: "Team",
      description: "Invite managers and staff using a one-time link.",
      icon: "user",
      status: hasTeam ? "Team active" : "Optional",
      ready: hasTeam,
    },
    {
      task: "assign",
      title: "Who gets the booking",
      description: "Customers choose a person, or your business assigns one.",
      icon: "list",
      status: "Ready to use",
      ready: true,
    },
    ...(role === "owner"
      ? [
          {
            task: "contact",
            title: "What staff can see",
            description:
              "Choose the customer details staff may see for their bookings.",
            icon: "lock" as const,
            status: "Ready to use",
            ready: true,
          },
          {
            task: "security",
            title: "Team sign-in security",
            description:
              "Whether managers and staff must use two-step sign-in.",
            icon: "lock" as const,
            status: "Ready to use",
            ready: true,
          },
        ]
      : []),
    {
      task: "cover",
      title: "Cover photo",
      description: "The first thing customers see on your listing.",
      icon: "camera",
      status: hasCover ? "Added" : "Optional",
      ready: hasCover,
    },
  ];
  // The cover is optional, so it never counts against setup progress.
  const available = tasks.filter((task) => task.task !== "cover");
  const ready = available.filter((task) => task.ready).length;
  return (
    <section className="cx-setup-hub mt-6" aria-label="Finish setup">
      <div className="cx-setup-head">
        <div>
          <p className="type-label text-quiet">{name} · Live</p>
          <h3>Finish setup</h3>
          <p className="type-body">
            Your listing is already in search. Booking and staff visibility
            settings are ready with defaults, and you can change them any time.
          </p>
        </div>
        <div className="cx-setup-ring">
          <progress
            className="sr-only"
            aria-label="Setup tasks ready"
            value={ready}
            max={available.length}
          />
          <svg aria-hidden="true" viewBox="0 0 88 88">
            <circle cx="44" cy="44" r="40" />
            <circle
              cx="44"
              cy="44"
              r="40"
              pathLength="100"
              strokeDasharray={[(ready * 100) / available.length, 100].join(
                " ",
              )}
            />
          </svg>
          <b aria-hidden="true">
            {ready}/{available.length}
          </b>
        </div>
      </div>
      <div className="cx-setup-tasks">
        {tasks.map((task) => (
          <article
            key={task.task}
            className="cx-setup-task"
            data-ready={task.ready || undefined}
          >
            <span className="cx-setup-icon">
              <Icon name={task.icon} />
            </span>
            <h4>{task.title}</h4>
            <p>{task.description}</p>
            <div className="cx-setup-actions">
              <ButtonLink
                size="sm"
                variant="outline"
                href={task.href ?? setupHref(org, task.task)}
                aria-label={`Open: ${task.title}`}
              >
                Open
              </ButtonLink>
              <span className="type-caption">{task.status}</span>
            </div>
          </article>
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        <a className="cx-tlink" href={setupHref(org, "profile")}>
          Your services and days
        </a>
        <a className="cx-tlink" href={setupHref(org, "history")}>
          History · Team changes
        </a>
      </div>
    </section>
  );
}
