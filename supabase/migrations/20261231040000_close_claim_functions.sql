-- "Claim a business" is gone (D-106): businesses list themselves. The screens
-- went in PR #228; this stops a signed-in person calling its functions directly.
--
-- Access only. The functions, listing_claims, claim_disputes and their records
-- stay. To undo it, grant the same list back to authenticated.
revoke execute on function
  public.claim_listing(uuid, text, text),
  public.dispute_claim(uuid, text),
  public.admin_decide_claim(uuid, text, text, text),
  public.admin_resolve_dispute(uuid, text, text),
  private.claim_listing(uuid, text, text),
  private.dispute_claim(uuid, text),
  private.admin_decide_claim(uuid, text, text, text),
  private.admin_resolve_dispute(uuid, text, text)
from authenticated;
