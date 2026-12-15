-- Completed bookings use the directory's business-review workflow.
-- Keep its enquiry eligibility and add completed bookings for the same listing.
create or replace function private.can_review(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.listings l
    where l.public_id = p_listing and not private.is_org_member(l.organisation_id)
      and (
        exists (select from public.enquiries e
          where e.sender_user_id = auth.uid() and e.listing_public_id = l.public_id)
        or exists (select from public.bookings b
          join public.service_offers o on o.id = b.offer_id and o.organisation_id = b.organisation_id
          where b.customer_id = auth.uid() and b.state = 'completed'
            and o.listing_public_id = l.public_id)
      )
  )
$$;

create function private.booking_review_listing(p_booking uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select o.listing_public_id
  from public.bookings b
  join public.service_offers o on o.id = b.offer_id and o.organisation_id = b.organisation_id
  join public.listings l on l.public_id = o.listing_public_id and l.status = 'live'
  where b.id = p_booking and b.customer_id = auth.uid() and b.state = 'completed'
    and not private.is_org_member(l.organisation_id)
$$;

create function public.booking_review_listing(p_booking uuid) returns uuid
language sql stable security invoker set search_path = '' as $$
  select private.booking_review_listing(p_booking)
$$;

revoke all on function private.booking_review_listing(uuid), public.booking_review_listing(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.booking_review_listing(uuid), public.booking_review_listing(uuid)
  to authenticated;
