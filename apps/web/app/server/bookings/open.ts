import type { ServerConfig } from "../security/config";

/** Bookings use test money only, so they stay off the live site for now. */
export function bookingsOpen(config: ServerConfig | undefined): boolean {
  return config?.environment === "local" || config?.environment === "staging";
}
