-- Readers could update every column of their own profile row, including
-- created_at (and id, which "Edit own profile" only kept equal to their own).
-- Limit UPDATE to the columns the app edits. RLS still limits it to their row;
-- security definer functions and service_role are unaffected.

begin;

revoke update on table public.profiles from authenticated;
grant update (display_name, tracking_start_date, tracking_start_goal_minutes, avatar)
  on table public.profiles to authenticated;

commit;
