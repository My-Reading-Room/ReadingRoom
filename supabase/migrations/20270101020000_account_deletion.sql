-- Account deletion (#16). Deleting a reader removes their auth.users row,
-- and every table that points at it cascades, except one: the retired
-- profile_share_invites.redeemed_by had no ON DELETE rule, so deleting anyone
-- who ever redeemed an old share invite failed. On 2027-01-01 that was 5 of
-- Prod's 9 readers (8 redeemed invites). It now clears like
-- friend_invite_codes.redeemed_by does.

begin;

alter table public.profile_share_invites
  drop constraint profile_share_invites_redeemed_by_fkey,
  add constraint profile_share_invites_redeemed_by_fkey
    foreign key (redeemed_by) references auth.users(id) on delete set null;

commit;
