import { throwStatus } from "../../auth/http.server";
import type { SignedIn } from "../../auth/session.server";
import { expireDue, rpc, type BookingState } from "./shared";

export { bookingPage } from "./business.server";

/** One row of my_bookings: this customer's own booking, in full. */
export interface MyBooking {
  id: string;
  state: BookingState;
  starts_at: string;
  minutes: number;
  service: string;
  business: string;
  address: string | null;
  amount_minor: number | null;
  mobile: boolean;
  suburb: string | null;
  travel_charge_minor: number;
  accept_by: string;
  hold_id: string | null;
  hold_expires_at: string | null;
  moved_late: boolean;
  moved_by_business: boolean;
  cancelled_by: string | null;
  customer_note: string | null;
  parent_id: string | null;
  quote_id: string | null;
  refund_minor: number;
  refund_done: boolean;
  created_at: string;
}

export interface MyQuote {
  id: string;
  state:
    "requested" | "quoted" | "approved" | "paid" | "withdrawn" | "declined";
  service: string;
  business: string;
  address: string | null;
  mobile_only: boolean;
  customer_note: string | null;
  parent_id: string | null;
  booking_id: string | null;
  booking_state: BookingState | null;
  created_at: string;
}

/** Every booking, or one with its extra work. */
export async function myBookings(
  signedIn: SignedIn,
  id: string | null = null,
): Promise<MyBooking[]> {
  await expireDue(signedIn.supabase);
  const { data, error } = await rpc<MyBooking[]>(
    signedIn.supabase,
    "my_bookings",
    { p_id: id },
  );
  if (error !== null) throwStatus(503, signedIn.headers);
  return data ?? [];
}

export async function myQuotes(
  signedIn: SignedIn,
  id: string | null = null,
): Promise<MyQuote[]> {
  const { data, error } = await rpc<MyQuote[]>(signedIn.supabase, "my_quotes", {
    p_id: id,
  });
  if (error !== null) throwStatus(503, signedIn.headers);
  return data ?? [];
}
