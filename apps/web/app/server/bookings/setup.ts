/** What a business sets up before customers can book, and what is missing. */
export const KINDS = ["bay", "team", "calendar"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_TEXT: Record<Kind, string> = {
  bay: "A bay at the workshop",
  team: "A team",
  calendar: "One person",
};

export interface SetupResource {
  id: string;
  kind: Kind;
  mobile: boolean;
  active: boolean;
  hours: number;
}
export interface SetupOffer {
  pricing: "fixed" | "quote";
  kind: Kind;
  active: boolean;
}
export interface SetupListing {
  mode: "fixed" | "mobile" | "both";
  live: boolean;
  bands: number;
}

/** Why a service can't be booked yet, in one sentence, or null when it can. */
export function notReady(
  offer: SetupOffer,
  listing: SetupListing | undefined,
  resources: readonly SetupResource[],
): string | null {
  if (!offer.active) return null;
  if (listing?.live !== true)
    return "Customers can book this once your listing is live.";
  if (listing.mode === "mobile" && offer.pricing === "quote")
    return "Mobile work needs a set price to be booked online. Customers can still send you an enquiry.";
  const fits = resources.filter((r) => r.active && r.kind === offer.kind);
  if (fits.length === 0)
    return `Add this below first: ${KIND_TEXT[offer.kind].toLowerCase()}.`;
  const open = fits.filter((r) => r.hours > 0);
  if (open.length === 0) return "Set weekly hours below first.";
  if (listing.mode === "mobile") {
    if (!open.some((r) => r.mobile))
      return "Switch on “Travels to customers” for whoever does this work.";
    if (listing.bands === 0) return "Add how far you travel below first.";
  }
  return null;
}
